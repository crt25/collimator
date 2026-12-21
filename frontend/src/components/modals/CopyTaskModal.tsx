import { useEffect, useState } from "react";
import { defineMessages, FormattedMessage, useIntl } from "react-intl";
import { useRouter } from "next/router";
import { Dialog, Portal } from "@chakra-ui/react";
import { ModalMessages } from "@/i18n/modal-messages";
import { useCopyTask } from "@/api/collimator/hooks/tasks/useCopyTask";
import { ExistingTask } from "@/api/collimator/models/tasks/existing-task";
import { taskTitleMaxLength } from "@/components/task/TaskForm";
import { toaster } from "../Toaster";
import Input from "../form/Input";
import Button from "../Button";

const messages = defineMessages({
  title: {
    id: "CopyTaskModal.title",
    defaultMessage: "Copy task",
  },
  titleLabel: {
    id: "CopyTaskModal.titleLabel",
    defaultMessage: "Title",
  },
  defaultTitle: {
    id: "CopyTaskModal.defaultTitle",
    defaultMessage: "Copy of {title}",
  },
  copyButton: {
    id: "CopyTaskModal.copyButton",
    defaultMessage: "Copy",
  },
  copySuccess: {
    id: "CopyTaskModal.copySuccess",
    defaultMessage: "Task copied successfully",
  },
  copyError: {
    id: "CopyTaskModal.copyError",
    defaultMessage: "Failed to copy task. Please try again.",
  },
  goToTask: {
    id: "CopyTaskModal.goToTask",
    defaultMessage: "Go to task",
  },
});

interface CopyTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: ExistingTask;
}

const CopyTaskModal = ({ isOpen, onClose, task }: CopyTaskModalProps) => {
  const intl = useIntl();
  const router = useRouter();
  const copyTask = useCopyTask();
  const [title, setTitle] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTitle(
        intl
          .formatMessage(messages.defaultTitle, { title: task.title })
          .slice(0, taskTitleMaxLength),
      );
    }
  }, [isOpen, intl, task.title]);

  const trimmedTitle = title.trim();

  const onCopy = async () => {
    setIsSubmitting(true);
    try {
      const newTask = await copyTask(task.id, trimmedTitle);

      onClose();

      toaster.success({
        id: `copy-task-success-${newTask.id}`,
        title: intl.formatMessage(messages.copySuccess),
        action: {
          label: intl.formatMessage(messages.goToTask),
          onClick: () => {
            router.push(`/task/${newTask.id}/detail`);
          },
        },
        closable: true,
      });
    } catch (error) {
      toaster.error({
        id: "copy-task-error",
        title: intl.formatMessage(messages.copyError),
        closable: true,
      });
      throw error;
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(details) => !details.open && !isSubmitting && onClose()}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="copy-task-modal">
            <Dialog.Header>
              <Dialog.Title>
                <FormattedMessage {...messages.title} />
              </Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Input
                label={messages.titleLabel}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={taskTitleMaxLength}
                data-testid="copy-task-title-input"
              />
            </Dialog.Body>
            <Dialog.Footer>
              <Button
                onClick={onClose}
                variant="secondary"
                disabled={isSubmitting}
                data-testid="copy-task-cancel-button"
              >
                {intl.formatMessage(ModalMessages.cancel)}
              </Button>
              <Button
                onClick={onCopy}
                variant="primary"
                disabled={
                  !trimmedTitle ||
                  trimmedTitle.length > taskTitleMaxLength ||
                  isSubmitting
                }
                data-testid="copy-task-confirm-button"
              >
                {intl.formatMessage(messages.copyButton)}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};

export default CopyTaskModal;
