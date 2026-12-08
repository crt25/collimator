import { defineMessages, useIntl } from "react-intl";
import { LuCopy, LuDownload, LuTrash } from "react-icons/lu";
import { useState } from "react";
import { useRouter } from "next/router";
import {
  JUPYTER_TASK_EXPORT_FILENAME,
  SCRATCH_TASK_EXPORT_FILENAME,
} from "iframe-rpc-react/src";
import { useDeleteTask } from "@/api/collimator/hooks/tasks/useDeleteTask";
import { getErrorMessageDescriptor } from "@/errors/errorMessages";
import { ButtonMessages } from "@/i18n/button-messages";
import { ConflictError } from "@/errors/api";
import { downloadBlob } from "@/utilities/download";
import { messages as taskMessages } from "@/i18n/task-messages";
import { useIsCreatorOrAdmin } from "@/hooks/useIsCreatorOrAdmin";
import { ExistingTask } from "@/api/collimator/models/tasks/existing-task";
import { TaskType } from "@/api/collimator/generated/models";
import DropdownMenu from "../DropdownMenu";
import { toaster } from "../Toaster";
import { Modal } from "../form/Modal";
import CopyTaskModal from "../modals/CopyTaskModal";

const messages = defineMessages({
  copyTask: {
    id: "TaskActions.copyTask",
    defaultMessage: "Copy Task",
  },
  deleteTask: {
    id: "TaskActions.deleteTask",
    defaultMessage: "Delete Task",
  },
  deleteConfirmationTitle: {
    id: "TaskActions.deleteConfirmation.title",
    defaultMessage: "Delete Task",
  },
  deleteConfirmationBody: {
    id: "TaskActions.deleteConfirmation.body",
    defaultMessage: "Are you sure? You can't undo this action afterwards.",
  },
  deleteConfirmationConfirm: {
    id: "TaskActions.deleteConfirmation.confirm",
    defaultMessage: "Delete Task",
  },
  deleteConfirmationCancel: {
    id: "TaskActions.deleteConfirmation.cancel",
    defaultMessage: "Cancel",
  },
  deleteSuccessMessage: {
    id: "TaskActions.deleteSuccessMessage",
    defaultMessage: "Task deleted successfully",
  },
  deleteErrorMessage: {
    id: "TaskActions.deleteErrorMessage",
    defaultMessage: "There was an error deleting the task. Please try again!",
  },
  exportError: {
    id: "TaskActions.exportError",
    defaultMessage:
      "An unexpected error happened while exporting the task. Please try again!",
  },
  taskIsAlreadyInUseMessage: {
    id: "TaskActions.taskIsAlreadyInUseMessage",
    defaultMessage:
      "This task cannot be deleted because it is currently in use by one or more classes.",
  },
});

const TaskActions = ({
  task,
  taskFile,
}: {
  task: ExistingTask;
  taskFile: Blob;
}) => {
  const intl = useIntl();
  const router = useRouter();
  const deleteTask = useDeleteTask();
  const isCreatorOrAdmin = useIsCreatorOrAdmin(task.creatorId);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isCopyModalOpen, setIsCopyModalOpen] = useState(false);

  const getTaskExportFilename = (taskType: TaskType): string => {
    switch (taskType) {
      case TaskType.SCRATCH:
        return SCRATCH_TASK_EXPORT_FILENAME;
      case TaskType.JUPYTER:
        return JUPYTER_TASK_EXPORT_FILENAME;
    }
  };

  const handleDeleteConfirm = async () => {
    try {
      if (task?.isInUse) {
        toaster.error({
          id: `task-delete-in-use-${task.id}`,
          title: intl.formatMessage(messages.taskIsAlreadyInUseMessage),
        });
        return;
      }

      await deleteTask(task.id);

      toaster.success({
        id: `task-delete-success-${task.id}`,
        title: intl.formatMessage(messages.deleteSuccessMessage),
      });
      router.push(`/task`);
    } catch (error) {
      if (error instanceof ConflictError) {
        toaster.error({
          id: `task-delete-conflict-${task.id}`,
          title: intl.formatMessage(getErrorMessageDescriptor(error.errorCode)),
        });
      } else {
        toaster.error({
          id: `task-delete-error-${task.id}`,
          title: intl.formatMessage(messages.deleteErrorMessage),
        });
      }
    }
  };

  const onExportTask = () => {
    try {
      downloadBlob(taskFile, getTaskExportFilename(task.type));
    } catch (error) {
      console.error(error);
      toaster.error({
        id: `task-export-error-${task.id}`,
        title: intl.formatMessage(messages.exportError),
      });
    }
  };

  return (
    <>
      <DropdownMenu
        trigger={intl.formatMessage(ButtonMessages.actions)}
        variant="emphasized"
        testId={`task-${task.id}-actions-dropdown-button`}
      >
        <DropdownMenu.Item
          onClick={onExportTask}
          icon={<LuDownload />}
          testId={`task-${task.id}-export-button`}
        >
          {intl.formatMessage(taskMessages.exportTask)}
        </DropdownMenu.Item>
        {isCreatorOrAdmin && (
          <DropdownMenu.Item
            onClick={() => setIsCopyModalOpen(true)}
            icon={<LuCopy />}
            testId={`task-${task.id}-copy-button`}
          >
            {intl.formatMessage(messages.copyTask)}
          </DropdownMenu.Item>
        )}
        {isCreatorOrAdmin && !task.isInUse && (
          <DropdownMenu.Item
            onClick={() => setIsDeleteModalOpen(true)}
            icon={<LuTrash />}
            testId={`task-${task.id}-delete-button`}
          >
            {intl.formatMessage(messages.deleteTask)}
          </DropdownMenu.Item>
        )}
      </DropdownMenu>
      <Modal
        title={intl.formatMessage(messages.deleteConfirmationTitle)}
        description={intl.formatMessage(messages.deleteConfirmationBody)}
        confirmButtonText={intl.formatMessage(
          messages.deleteConfirmationConfirm,
        )}
        cancelButtonText={intl.formatMessage(messages.deleteConfirmationCancel)}
        onConfirm={handleDeleteConfirm}
        open={isDeleteModalOpen}
        onOpenChange={(details) => setIsDeleteModalOpen(details.open)}
      />
      <CopyTaskModal
        isOpen={isCopyModalOpen}
        onClose={() => setIsCopyModalOpen(false)}
        task={task}
      />
    </>
  );
};

export default TaskActions;
