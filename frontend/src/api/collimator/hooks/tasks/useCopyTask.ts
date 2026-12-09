import { useCallback } from "react";
import { ExistingTask } from "../../models/tasks/existing-task";
import { tasksControllerCopyV0 } from "../../generated/endpoints/tasks/tasks";
import { useAuthenticationOptions } from "../authentication/useAuthenticationOptions";
import { useRevalidateTaskList } from "./useRevalidateTaskList";

type CopyTaskType = (id: number, title: string) => Promise<ExistingTask>;

const copyAndTransform = (
  options: RequestInit,
  id: number,
  title: string,
): ReturnType<CopyTaskType> =>
  tasksControllerCopyV0(id, { title }, options).then(ExistingTask.fromDto);

export const useCopyTask = (): CopyTaskType => {
  const revalidateTaskList = useRevalidateTaskList();
  const authOptions = useAuthenticationOptions();

  return useCallback<CopyTaskType>(
    (id, title) =>
      copyAndTransform(authOptions, id, title).then((result) => {
        revalidateTaskList();

        return result;
      }),
    [authOptions, revalidateTaskList],
  );
};
