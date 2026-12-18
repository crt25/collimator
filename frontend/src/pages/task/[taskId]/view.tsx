import { useRouter } from "next/router";
import { useCallback, useMemo, useRef, useState } from "react";
import { defineMessages, FormattedMessage, useIntl } from "react-intl";
import { Container } from "@chakra-ui/react";
import { Language } from "iframe-rpc-react/src";
import TaskActions from "@/components/task/TaskActions";
import TaskNavigation from "@/components/task/TaskNavigation";
import { useTask, useTaskFile } from "@/api/collimator/hooks/tasks/useTask";
import { useTaskWithReferenceSolutions } from "@/api/collimator/hooks/tasks/useTaskWithReferenceSolutions";
import MultiSwrContent from "@/components/MultiSwrContent";
import Header from "@/components/header/Header";
import CrtNavigation from "@/components/CrtNavigation";
import PageHeading from "@/components/PageHeading";
import Select from "@/components/form/Select";
import Breadcrumbs from "@/components/Breadcrumbs";
import EmbeddedApp, { EmbeddedAppRef } from "@/components/EmbeddedApp";
import { useFileHash } from "@/hooks/useFileHash";
import { getEmbeddedAppUrl } from "@/utilities/embedded-app-url";
import { executeAsyncWithToasts } from "@/utilities/task";
import { messages as taskMessages } from "@/i18n/task-messages";

const messages = defineMessages({
  title: {
    id: "TaskDetail.title",
    defaultMessage: "Task - {title}",
  },
  solutionSelectLabel: {
    id: "TaskDetail.solutionSelectLabel",
    defaultMessage: "Displaying",
  },
  taskOption: {
    id: "TaskDetail.taskOption",
    defaultMessage: "Task: {title}",
  },
  referenceOption: {
    id: "TaskDetail.referenceOption",
    defaultMessage: "Reference: {title}",
  },
});

const taskOptionValue = "task";

const TaskDetail = () => {
  const router = useRouter();
  const intl = useIntl();

  const { taskId } = router.query as {
    taskId: string;
  };

  const {
    data: task,
    error: taskError,
    isLoading: isLoadingTask,
  } = useTask(taskId);

  const {
    data: taskFile,
    isLoading: isLoadingTaskFile,
    error: taskFileError,
  } = useTaskFile(taskId);

  // not part of MultiSwrContent: the task must still show if this fails
  const { data: taskWithSolutions } = useTaskWithReferenceSolutions(taskId);
  const referenceSolutions = useMemo(
    () =>
      taskWithSolutions?.referenceSolutions.filter((s) => !s.isInitial) ?? [],
    [taskWithSolutions],
  );
  const solutionOptions = useMemo(
    () => [
      {
        value: taskOptionValue,
        label: intl.formatMessage(messages.taskOption, {
          title: task?.title ?? "",
        }),
      },
      ...referenceSolutions.map((s) => ({
        value: `${s.id}`,
        label: intl.formatMessage(messages.referenceOption, { title: s.title }),
      })),
    ],
    [referenceSolutions, intl, task?.title],
  );
  const [selectedValue, setSelectedValue] = useState(taskOptionValue);
  const selectedSolution = referenceSolutions.find(
    (s) => `${s.id}` === selectedValue,
  );

  const iframeSrc = useMemo(
    () => (task ? getEmbeddedAppUrl(task.type, "solve") : null),
    [task],
  );

  const taskFileHash = useFileHash(taskFile);

  const embeddedApp = useRef<EmbeddedAppRef | null>(null);

  const onAppAvailable = useCallback(async () => {
    if (embeddedApp.current && taskFile && selectedSolution) {
      await executeAsyncWithToasts(
        () =>
          embeddedApp.current!.sendRequest("loadSubmission", {
            task: taskFile,
            submission: selectedSolution.solution,
            language: intl.locale as Language,
          }),
        { intl, descriptor: taskMessages.cannotLoadSubmission },
      );
    } else if (embeddedApp.current && taskFile) {
      await executeAsyncWithToasts(
        () =>
          embeddedApp.current!.sendRequest("loadTask", {
            task: taskFile,
            language: intl.locale as Language,
          }),
        { intl, descriptor: taskMessages.cannotLoadTask },
      );
    }
    // since taskFileHash is a blob, use its hash as a proxy for its content
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskFile, taskFileHash, intl.locale, selectedSolution]);

  return (
    <>
      <Header
        title={messages.title}
        titleParameters={{
          title: task?.title ?? "",
        }}
      />
      <Container marginBottom="md">
        <Breadcrumbs>
          <CrtNavigation breadcrumb task={task} />
        </Breadcrumbs>
        <MultiSwrContent
          data={[task, taskFile]}
          errors={[taskError, taskFileError]}
          isLoading={[isLoadingTask, isLoadingTaskFile]}
        >
          {([task, taskFile]) => (
            <>
              <PageHeading
                actions={<TaskActions task={task} taskFile={taskFile} />}
                description={task.description}
              >
                {task.title}
              </PageHeading>
              <TaskNavigation taskId={task?.id} />
              {referenceSolutions.length > 0 && (
                <Select
                  testID="task-view-solution-select"
                  label={messages.solutionSelectLabel}
                  options={solutionOptions}
                  value={selectedValue}
                  onValueChange={setSelectedValue}
                  size="sm"
                  maxWidth="xs"
                  flexDirection="row"
                  alignItems="center"
                  css={{ "& [data-part='control']": { flex: 1 } }}
                />
              )}
              {(!!iframeSrc && (
                <EmbeddedApp
                  src={iframeSrc}
                  ref={embeddedApp}
                  onAppAvailable={onAppAvailable}
                />
              )) || (
                <FormattedMessage
                  id="TaskDetail.unsupportedApp"
                  defaultMessage="The unsupported application type {type} was selected (Task id {taskId}). Please report this issue."
                  values={{
                    type: task.type,
                    taskId: task.id,
                  }}
                />
              )}
            </>
          )}
        </MultiSwrContent>
      </Container>
    </>
  );
};

export default TaskDetail;
