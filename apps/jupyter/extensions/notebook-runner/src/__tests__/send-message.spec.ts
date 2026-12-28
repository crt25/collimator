import { FailedToSendMessageError } from "../errors/task-errors";
import { ToastType } from "../iframe-rpc/src";
import { sendMessage } from "../send-message";
import { expectError } from "./helpers/common";
import { createDeferred } from "./helpers/kernel-setup";
import { flushMicrotasks } from "./helpers/loading-state";

jest.mock("@jupyterlab/notebook", () => ({ NotebookActions: {} }));
jest.mock("../iframe-rpc/src", () => ({
  ToastType: { Success: "success", Error: "error", Info: "info" },
  Language: { en: "en", fr: "fr" },
}));

describe("sendMessage", () => {
  const send = (sendRequest: jest.Mock): Promise<void> =>
    sendMessage("A title", "A message", ToastType.Success, sendRequest);

  const expectSendFailure = async (sendRequest: jest.Mock): Promise<void> => {
    const error = await expectError(
      () => send(sendRequest),
      FailedToSendMessageError,
    );

    expect(error.message).toBe("Failed to send message: boom");
  };

  it("should post the title, message and type to the platform", async () => {
    const sendRequest = jest.fn().mockResolvedValue("answer");

    await expect(send(sendRequest)).resolves.toBeUndefined();

    expect(sendRequest.mock.calls).toEqual([
      [
        "postMessage",
        { title: "A title", message: "A message", type: "success" },
      ],
    ]);
  });

  it("should wrap an error of the request", async () => {
    await expectSendFailure(jest.fn().mockRejectedValue(new Error("boom")));
  });

  it("should wrap a rejection that is not an error", async () => {
    await expectSendFailure(jest.fn().mockRejectedValue("boom"));
  });

  it("should reject when the request throws right away", async () => {
    await expectSendFailure(
      jest.fn(() => {
        throw new Error("boom");
      }),
    );
  });

  it("should settle only after the platform has answered", async () => {
    const answer = createDeferred();
    let settled = false;

    const sending = send(jest.fn().mockReturnValue(answer.promise)).then(() => {
      settled = true;
    });
    await flushMicrotasks();

    expect(settled).toBe(false);
    answer.resolve();
    await sending;
    expect(settled).toBe(true);
  });
});
