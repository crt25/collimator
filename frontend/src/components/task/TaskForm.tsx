import { useCallback, useContext, useMemo, useRef, useState } from "react";
import {
  defineMessages,
  FormattedMessage,
  IntlShape,
  MessageDescriptor,
  useIntl,
} from "react-intl";
import { useForm } from "react-hook-form";
import * as yup from "yup";
import styled from "@emotion/styled";
import { Submission } from "iframe-rpc-react/src";
import { Box, Field, Grid, GridItem, Stack } from "@chakra-ui/react";
import { AuthenticationContext } from "@/contexts/AuthenticationContext";
import { UserRole } from "@/types/user/user-role";
import { useYupSchema } from "@/hooks/useYupSchema";
import { useYupResolver } from "@/hooks/useYupResolver";
import {
  CreateSolutionTestDto,
  TaskType,
  UpdateReferenceSolutionDto,
} from "@/api/collimator/generated/models";
import { useNavigationObserver } from "@/utilities/navigation-observer";
import { getTaskTypeMessage } from "@/i18n/task-type-messages";
import { getErrorMessageDescriptor } from "@/errors/errorMessages";
import ConfirmationModal from "@/components/modals/ConfirmationModal";
import { ConflictError } from "@/errors/api";
import Input from "../form/Input";
import SubmitFormButton from "../form/SubmitFormButton";
import TextArea from "../form/TextArea";
import Select from "../form/Select";
import Checkbox from "../form/Checkbox";
import Button from "../Button";
import EditTaskModal from "../modals/EditTaskModal";
import { EditedBadge } from "../EditedBadge";

import { toaster } from "../Toaster";

const EditTaskButton = styled(Button)`
  margin-top: 1rem;
  align-self: flex-start;
`;

const logModule = "[TaskForm]";

const messages = defineMessages({
  title: {
    id: "TaskForm.title",
    defaultMessage: "Title",
  },
  description: {
    id: "TaskForm.description",
    defaultMessage: "Description",
  },
  type: {
    id: "TaskForm.type",
    defaultMessage: "Type",
  },
  blobValidation: {
    id: "TaskForm.blobValidation",
    defaultMessage: "The provided file data is invalid",
  },
  saveSuccess: {
    id: "TaskForm.SaveSuccess",
    defaultMessage: "The task was saved successfully.",
  },
  saveError: {
    id: "TaskForm.SaveError",
    defaultMessage: "An error occurred while saving the task. Try again later.",
  },
  destructiveActionTitle: {
    id: "TaskForm.destructiveAction.title",
    defaultMessage: "This action will delete reference solutions",
  },
  destructiveActionBody: {
    id: "TaskForm.destructiveAction.body",
    defaultMessage:
      "This action will delete all reference solutions when you save the task. Are you sure you want to continue?",
  },
  destructiveActionButton: {
    id: "TaskForm.destructiveAction.button",
    defaultMessage: "Yes, continue",
  },
  closeConfirmationTitle: {
    id: "TaskForm.closeConfirmation.title",
    defaultMessage: "Attention: you may lose your work!",
  },
  closeConfirmationBody: {
    id: "TaskForm.closeConfirmation.body",
    defaultMessage:
      "You are about to leave the task editing interface without saving.\nAre you sure this is" +
      " what you want?",
  },
  closeConfirmationButton: {
    id: "TaskForm.closeConfirmation.button",
    defaultMessage: "Yes, I don't need to save.",
  },
  changeTypeConfirmationTitle: {
    id: "TaskForm.changeTypeConfirmation.title",
    defaultMessage: "Change task type",
  },
  changeTypeConfirmationBody: {
    id: "TaskForm.changeTypeConfirmation.body",
    defaultMessage:
      "Changing the task type will require you to recreate the task in the new format. The existing task and any existing reference solutions will be deleted when you save. This action cannot be undone. Are you sure you want to continue?",
  },
  changeTypeConfirmationButton: {
    id: "TaskForm.changeTypeConfirmation.button",
    defaultMessage: "Yes, change type",
  },
  taskCreationChangeTypeConfirmationTitle: {
    id: "TaskForm.taskCreationChangeTypeConfirmation.title",
    defaultMessage: "Change task type",
  },
  taskCreationChangeTypeConfirmationBody: {
    id: "TaskForm.taskCreationChangeTypeConfirmation.body",
    defaultMessage:
      "Changing the task type will require you to recreate the task in the new format. This action cannot be undone. Are you sure you want to continue?",
  },
  taskCreationChangeTypeConfirmationButton: {
    id: "TaskForm.taskCreationChangeTypeConfirmation.button",
    defaultMessage: "Yes, change type",
  },
  taskFileRequired: {
    id: "TaskForm.taskFileRequired",
    defaultMessage: "A task file is required before saving.",
  },
  saveConflictError: {
    id: "TaskForm.SaveConflictError",
    defaultMessage:
      "The task is now in use by one or more classes and can no longer be modified.",
  },
  isPublicLabel: {
    id: "TaskForm.isPublic",
    defaultMessage: "This task is public",
  },
  makePublicConfirmationTitle: {
    id: "TaskForm.makePublicConfirmation.title",
    defaultMessage: "Make this task public?",
  },
  makePublicConfirmationBody: {
    id: "TaskForm.makePublicConfirmation.body",
    defaultMessage:
      "Making a task public allows other users to view and use it. This action may be irreversible.\n" +
      "Are you sure you want to continue?",
  },
  makePublicConfirmationButton: {
    id: "TaskForm.makePublicConfirmation.button",
    defaultMessage: "Yes, make it public",
  },
});

enum ModalStates {
  none = "none",
  quitNoSave = "quitNoSave",
  changeTypeConfirmation = "changeTypeConfirmation",
  changeTaskFileConfirmation = "changeTaskFileConfirmation",
  taskEdit = "taskEdit",
  taskCreateChangeTaskFileConfirmation = "taskCreateChangeTaskFileConfirmation",
}

type TaskFormValues = {
  title: string;
  description: string;
  type: TaskType;
  taskFile: Blob | null;
  initialSolution: UpdateReferenceSolutionDto | null;
  initialSolutionFile: Blob | null;
  isPublic: boolean;
};

type TaskFile = Blob | undefined | null;

export type TaskFormSubmission = {
  title: string;
  description: string;
  type: TaskType;
  taskFile: Blob | null;
  initialSolution: UpdateReferenceSolutionDto | null;
  initialSolutionFile: Blob | null;
  isPublic: boolean;
  clearAllReferenceSolutions: boolean;
};

export const taskTitleMaxLength = 60;

const getYupSchema = (intl: IntlShape) => ({
  title: yup
    .string()
    .label(intl.formatMessage(messages.title))
    .required()
    .min(1)
    // Keep titles short so they don't break the task-page layout.
    // The student view is unaffected; this only constrains the editor.
    .max(taskTitleMaxLength),
  description: yup
    .string()
    .label(intl.formatMessage(messages.description))
    .required()
    .min(1)
    .max(2000),
  type: yup.string().oneOf(Object.values(TaskType)).required(),
  isPublic: yup.boolean().defined(),
  taskFile: yup
    .mixed<Blob>()
    .test(
      "is-blob",
      intl.formatMessage(messages.blobValidation),
      (v) => v instanceof Blob || v === null,
    )
    .nullable()
    .defined(),
  initialSolutionFile: yup
    .mixed<Blob>()
    .test(
      "is-blob",
      intl.formatMessage(messages.blobValidation),
      (v) => v instanceof Blob || v === null,
    )
    .nullable()
    .defined(),
  initialSolution: yup
    .object({
      id: yup.number().nullable().defined(),
      title: yup.string().defined(),
      description: yup.string().defined(),
      isInitial: yup.boolean().required(),
      tests: yup
        .array(
          yup
            .object({
              identifier: yup.string().nullable().defined(),
              name: yup.string().required(),
              contextName: yup.string().nullable().defined(),
              passed: yup.boolean().required(),
            })
            .required(),
        )
        .required(),
    })
    .nullable()
    .defined(),
});

const createSubmissionTests = (
  submission: Submission,
): CreateSolutionTestDto[] => [
  ...submission.failedTests.map((t) => ({ ...t, passed: false })),
  ...submission.passedTests.map((t) => ({ ...t, passed: true })),
];

class NoTaskFileError extends Error {
  constructor() {
    super("No task file was provided");
  }
}

const TaskForm = ({
  submitMessage,
  initialValues,
  onSubmit,
  hasReferenceSolutions = false,
  onConflictError,
  disabled = false,
}: {
  submitMessage: MessageDescriptor;
  initialValues?: Partial<TaskFormValues>;
  onSubmit: (data: TaskFormSubmission) => Promise<void>;
  hasReferenceSolutions?: boolean;
  onConflictError?: () => void;
  disabled?: boolean;
}) => {
  const intl = useIntl();
  const authenticationContext = useContext(AuthenticationContext);
  const isAdmin = authenticationContext.role === UserRole.admin;
  const [showMakePublicModal, setShowMakePublicModal] = useState(false);

  const [clearSolutionsOnSave, setClearSolutionsOnSave] = useState(false);

  const [openModal, setOpenModal] = useState<ModalStates>(ModalStates.none);

  // this tracks whether the user has confirmed a type change in this session
  // when true, the user can change the type without further confirmation and shows "Create" instead of "Edit" button
  const [hasTypeChanged, setHasTypeChanged] = useState(false);

  // react-hook-form's dirty check compares objects by own keys and Blobs have none,
  // so replacing the task file with another Blob never marks the form dirty
  const [hasTaskFileChanged, setHasTaskFileChanged] = useState(false);

  // this holds the type change awaiting user confirmation in the modal
  // it temporarily stores the new type while the confirmation modal is open
  const [pendingTypeChange, setPendingTypeChange] = useState<TaskType | null>(
    null,
  );

  const cannotNavigate = useRef(false);
  const confirmedActionRef = useRef(false);

  // derive if we are in task creation mode from the fact initialValues
  const isTaskCreation = useMemo(
    () =>
      initialValues?.taskFile === null || initialValues?.taskFile === undefined,
    [initialValues?.taskFile],
  );

  const schema = useYupSchema(getYupSchema(intl)) satisfies yup.ObjectSchema<{
    title: string;
    description: string;
    type: TaskType;
    taskFile: Blob | null;
    initialSolution: UpdateReferenceSolutionDto | null;
    initialSolutionFile: Blob | null;
    isPublic: boolean;
  }>;

  const resolver = useYupResolver(schema);

  const defaultValues = useMemo(
    () => ({
      type: TaskType.SCRATCH,
      title: "",
      description: "",
      isPublic: false,
      taskFile: null,
      initialSolution: null,
      initialSolutionFile: null,
      ...initialValues,
    }),
    [initialValues],
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty, dirtyFields },
    watch,
    reset,
    setValue,
    setError,
    control,
  } = useForm<TaskFormValues>({
    resolver,
    defaultValues,
  });

  const setValueClean = useCallback(
    <T extends keyof TaskFormValues>(
      field: keyof TaskFormValues,
      value: TaskFormValues[T],
    ) => {
      setValue(field, value, { shouldDirty: true, shouldValidate: true });
    },
    [setValue],
  );

  const taskFile: TaskFile = watch("taskFile");
  const taskType: TaskType = watch("type");
  const initialSolution = watch("initialSolution");

  // when the form becomes dirty, we do not allow navigation
  const shouldStopNavigation = useCallback(() => {
    cannotNavigate.current = isDirty || hasTaskFileChanged;

    return cannotNavigate.current;
  }, [isDirty, hasTaskFileChanged]);

  const onNavigate = useCallback(() => {
    setOpenModal(ModalStates.quitNoSave);
  }, []);

  const handleIsPublicBeforeChange = useCallback((newValue: boolean) => {
    // Only show confirmation when trying to make the task public
    if (newValue === true) {
      setShowMakePublicModal(true);
      return false; // Prevent immediate change, wait for confirmation
    }
    return true; // Allow unchecking without confirmation
  }, []);

  const handleConfirmMakePublic = useCallback(() => {
    setValue("isPublic", true, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }, [setValue]);

  const navigate = useNavigationObserver({
    shouldStopNavigation,
    onNavigate,
  });

  const handleTypeBeforeChange = useCallback(
    (newType: TaskType) => {
      if (!taskFile) {
        return true;
      }

      setPendingTypeChange(newType);
      setOpenModal(
        isTaskCreation
          ? ModalStates.taskCreateChangeTaskFileConfirmation
          : ModalStates.changeTypeConfirmation,
      );
      return false;
    },
    [isTaskCreation, taskFile],
  );

  const onConfirmTypeChange = useCallback(() => {
    if (!pendingTypeChange) {
      return;
    }

    confirmedActionRef.current = true;
    setValueClean("type", pendingTypeChange);
    setValueClean("taskFile", null);
    setValueClean("initialSolution", null);
    setValueClean("initialSolutionFile", null);
    setHasTypeChanged(true);
    setHasTaskFileChanged(false);
    setClearSolutionsOnSave(true);
    setPendingTypeChange(null);
    setOpenModal(ModalStates.none);
  }, [pendingTypeChange, setValueClean]);

  const onCancelTypeChange = useCallback(() => {
    setPendingTypeChange(null);
    setOpenModal(ModalStates.none);
  }, []);

  const handleOpenEditTask = useCallback(() => {
    if (hasTypeChanged || !hasReferenceSolutions) {
      setOpenModal(ModalStates.taskEdit);
    } else {
      setOpenModal(ModalStates.changeTaskFileConfirmation);
    }
  }, [hasTypeChanged, hasReferenceSolutions]);

  const onConfirmChangeTaskFileAction = useCallback(() => {
    confirmedActionRef.current = true;
    setClearSolutionsOnSave(true);
    setOpenModal(ModalStates.taskEdit);
  }, []);

  const closeModal = useCallback(() => {
    setOpenModal(ModalStates.none);
  }, []);

  const handleEditModalSave = useCallback(
    (task: { file: Blob; initialSolution: Submission }) => {
      setValueClean("taskFile", task.file);
      setValueClean("initialSolutionFile", task.initialSolution.file);
      setValueClean(
        "initialSolution",
        // if possible, use the existing initial solution id,
        // otherwise set it to null and create a new one
        {
          id: initialSolution?.id ?? null,
          title: "",
          description: "",
          isInitial: true,
          tests: createSubmissionTests(task.initialSolution),
        } satisfies UpdateReferenceSolutionDto,
      );
      setHasTaskFileChanged(true);
      setOpenModal(ModalStates.none);
    },
    [initialSolution, setValueClean],
  );

  const onSubmitWrapper = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      let data: TaskFormValues;

      handleSubmit(async (v: TaskFormValues) => {
        data = v;

        // A null taskFile affects UI state:
        // - modal selection in task detail pages
        // - button text in this form
        // but more critically, the API requires a non-null taskFile for persistence.
        // Therefore, we block submission if taskFile is null.
        if (data.taskFile === null) {
          setError("taskFile", {
            type: "manual",
            message: intl.formatMessage(messages.taskFileRequired),
          });
          throw new NoTaskFileError();
        }

        await onSubmit({
          title: data.title,
          description: data.description,
          type: data.type,
          taskFile: data.taskFile,
          initialSolution: data.initialSolution,
          initialSolutionFile: data.initialSolutionFile,
          isPublic: data.isPublic,
          clearAllReferenceSolutions: clearSolutionsOnSave,
        } satisfies TaskFormSubmission);

        // allow navigation after the task has been saved
        cannotNavigate.current = false;

        setHasTypeChanged(false);
        setHasTaskFileChanged(false);
        setClearSolutionsOnSave(false);

        // reset the form to the updated values
        // and mark the blob as not changed
        // so the user can navigate without confirmation
        reset(data);

        toaster.success({
          id: "task-save-success",
          title: intl.formatMessage(messages.saveSuccess),
          closable: true,
        });
      })(e).catch((err) => {
        console.error(`${logModule} Error saving task`, err);

        if (err instanceof NoTaskFileError) {
          toaster.error({
            id: "task-file-required",
            title: intl.formatMessage(messages.taskFileRequired),
            closable: true,
          });
          return;
        }

        if (err instanceof ConflictError) {
          toaster.error({
            id: "task-conflict-error",
            title: intl.formatMessage(getErrorMessageDescriptor(err.errorCode)),
            closable: true,
          });
          onConflictError?.();
          return;
        }

        toaster.error({
          id: "task-save-error",
          title: intl.formatMessage(messages.saveError),
          closable: true,
        });
      });
    },
    [
      handleSubmit,
      onSubmit,
      reset,
      intl,
      clearSolutionsOnSave,
      onConflictError,
      setError,
    ],
  );

  // If the initialValues are provided, show the EditedBadge for fields that have been modified
  const showEditedBadges = !!initialValues;

  const canSubmit = isDirty || hasTaskFileChanged;

  return (
    <>
      <form onSubmit={onSubmitWrapper} data-testid="task-form">
        <Grid templateColumns="repeat(12, 1fr)" gap={4}>
          <GridItem colSpan={{ base: 12, md: 6 }}>
            <Input
              label={messages.title}
              {...register("title")}
              data-testid="title"
              errorText={errors.title?.message}
              labelBadge={
                showEditedBadges && dirtyFields.title && <EditedBadge />
              }
              disabled={disabled}
            />
            <TextArea
              label={messages.description}
              {...register("description")}
              data-testid="description"
              errorText={errors.description?.message}
              labelBadge={
                showEditedBadges && dirtyFields.description && <EditedBadge />
              }
              disabled={disabled}
            />

            {isAdmin && (
              <Checkbox
                name="isPublic"
                control={control}
                label={messages.isPublicLabel}
                showEditedBadge={showEditedBadges}
                testID="isPublic"
                disabled={disabled}
                shouldAllowValueChange={handleIsPublicBeforeChange}
              />
            )}
            {!disabled && (
              <Field.Root
                invalid={
                  !!errors.taskFile ||
                  !!errors.initialSolution ||
                  !!errors.initialSolutionFile
                }
              >
                <Stack>
                  <EditTaskButton
                    data-testid="edit-task-button"
                    type="button"
                    onClick={handleOpenEditTask}
                    disabled={disabled}
                  >
                    {!taskFile ? (
                      <FormattedMessage
                        id="TaskForm.blob.create"
                        defaultMessage="Create task in external application"
                      />
                    ) : (
                      <FormattedMessage
                        id="TaskForm.blob.edit"
                        defaultMessage="Edit task in external application"
                      />
                    )}
                  </EditTaskButton>

                  <Field.ErrorText>
                    {errors.taskFile?.message}
                    {errors.initialSolution?.message}
                    {errors.initialSolutionFile?.message}
                  </Field.ErrorText>
                </Stack>
              </Field.Root>
            )}
          </GridItem>
          <GridItem colSpan={{ base: 12, md: 6 }}>
            <Field.Root>
              <Select
                name="type"
                control={control}
                alwaysShow
                label={messages.type}
                showEditedBadge={showEditedBadges}
                shouldAllowValueChange={handleTypeBeforeChange}
                options={Object.values(TaskType).map((taskType) => ({
                  value: taskType,
                  label: getTaskTypeMessage(taskType as TaskType),
                }))}
                testID="type"
                disabled={disabled}
              >
                <Field.ErrorText>{errors.type?.message}</Field.ErrorText>
              </Select>
            </Field.Root>
          </GridItem>
        </Grid>
        {!disabled && (
          <Box display="flex" justifyContent="flex-end">
            <SubmitFormButton label={submitMessage} disabled={!canSubmit} />
          </Box>
        )}
        <EditTaskModal
          isShown={openModal === ModalStates.taskEdit}
          setIsShown={closeModal}
          initialTask={hasTypeChanged ? null : taskFile}
          taskType={taskType}
          onSave={handleEditModalSave}
        />
      </form>
      <ConfirmationModal
        isShown={openModal === ModalStates.quitNoSave}
        setIsShown={(isShown) => !isShown && setOpenModal(ModalStates.none)}
        onConfirm={navigate}
        isDangerous
        messages={{
          title: messages.closeConfirmationTitle,
          body: messages.closeConfirmationBody,
          confirmButton: messages.closeConfirmationButton,
        }}
      />
      <ConfirmationModal
        isShown={showMakePublicModal}
        setIsShown={setShowMakePublicModal}
        onConfirm={handleConfirmMakePublic}
        isDangerous
        messages={{
          title: messages.makePublicConfirmationTitle,
          body: messages.makePublicConfirmationBody,
          confirmButton: messages.makePublicConfirmationButton,
        }}
      />

      <ConfirmationModal
        isShown={openModal === ModalStates.changeTypeConfirmation}
        setIsShown={(isShown) => {
          if (!isShown) {
            if (confirmedActionRef.current) {
              confirmedActionRef.current = false;
            } else {
              onCancelTypeChange();
            }
          }
        }}
        onConfirm={onConfirmTypeChange}
        isDangerous
        messages={{
          title: messages.changeTypeConfirmationTitle,
          body: messages.changeTypeConfirmationBody,
          confirmButton: messages.changeTypeConfirmationButton,
        }}
      />

      <ConfirmationModal
        isShown={openModal === ModalStates.taskCreateChangeTaskFileConfirmation}
        setIsShown={(isShown) => {
          if (!isShown) {
            if (confirmedActionRef.current) {
              confirmedActionRef.current = false;
            } else {
              onCancelTypeChange();
            }
          }
        }}
        onConfirm={onConfirmTypeChange}
        isDangerous
        messages={{
          title: messages.taskCreationChangeTypeConfirmationTitle,
          body: messages.taskCreationChangeTypeConfirmationBody,
          confirmButton: messages.taskCreationChangeTypeConfirmationButton,
        }}
      />

      <ConfirmationModal
        isShown={openModal === ModalStates.changeTaskFileConfirmation}
        data-testid="change-task-file-confirmation-modal"
        setIsShown={(isShown) => {
          if (!isShown) {
            if (confirmedActionRef.current) {
              confirmedActionRef.current = false;
            } else {
              closeModal();
            }
          }
        }}
        onConfirm={onConfirmChangeTaskFileAction}
        isDangerous
        messages={{
          title: messages.destructiveActionTitle,
          body: messages.destructiveActionBody,
          confirmButton: messages.destructiveActionButton,
        }}
      />
    </>
  );
};

export default TaskForm;
