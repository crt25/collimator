import { JupyterFrontEnd } from "@jupyterlab/application";
import { INotebookTracker, NotebookPanel } from "@jupyterlab/notebook";
import { IKernelConnection } from "@jupyterlab/services/lib/kernel/kernel";
import { Contents, ContentsManager, KernelMessage } from "@jupyterlab/services";
import {
  setupKernel,
  executePythonInKernel,
  writeJsonToVirtualFilesystem,
} from "./utils";
import { EmbeddedPythonCallbacks } from "./iframe-api";
import { LoadingStateManager } from "./loading-state";
import { gradingPanels } from "./kernel/kernel-preparation";

const logModule = "[Jupyter][packages]";

/**
 * resolver for `_packagesReady`. it is called once the student-task notebook's
 * kernel has finished installing packages and copying the notebook content
 * into the virtual filesystem.
 */
let _setPackagesReady: () => void = () => {};
/**
 * resolver for `_packagesReady`. it is called if the student-task notebook's
 * kernel has ran into an error while installing packages and copying the notebook content
 * into the virtual filesystem.
 */
let _setPackagesFailed: (error: unknown) => void = () => {};

/**
 * this resolves when the student task notebook is ready to run cells against.
 * this exists because the install runs asynchronously in the background as
 * soon as the panel opens, but the user can click 'run all' at any point
 * during that window.
 */
const _packagesReady = new Promise<void>((resolve, reject) => {
  _setPackagesReady = resolve;
  _setPackagesFailed = reject;
});

export const waitForPackagesReady = (): Promise<void> => _packagesReady;

const studentWorkingDirectory = "/student";

const autoInstallPackages =
  (contentsManager: ContentsManager, notebookPath: string) =>
  async (kernel: IKernelConnection): Promise<void> => {
    kernel.iopubMessage.connect((_, msg) => {
      if (KernelMessage.isStatusMsg(msg)) {
        // ignore status messages
      } else if (KernelMessage.isStreamMsg(msg)) {
        console.debug(`${logModule} [${kernel.id}]`, msg.content.text);
      } else if (KernelMessage.isExecuteInputMsg(msg)) {
        console.debug(
          `${logModule} [${kernel.id}] Executing code (${msg.content.execution_count}):\n`,
          msg.content.code,
        );
      } else if (KernelMessage.isExecuteResultMsg(msg)) {
        console.debug(
          `${logModule} [${kernel.id}] Finished executing code (${msg.content.execution_count}):`,
          msg.content.data,
        );
      } else {
        console.debug(`${logModule} [${kernel.id}] IOPub message:`, msg);
      }
    });

    console.debug(`${logModule} Installing packages...`, kernel.id);
    await installOtter(kernel);
    console.debug(`${logModule} Finished installing packages`, kernel.id);

    const isStudentNotebook =
      // JupyterLite seems to sometimes use a leading slash and sometimes not, hence
      // the two checks here.
      notebookPath === EmbeddedPythonCallbacks.studentTaskLocation ||
      notebookPath === EmbeddedPythonCallbacks.studentTaskLocation.slice(1);

    if (isStudentNotebook) {
      console.debug(
        `${logModule} Opened student notebook - copying notebook to the virtual filesystem to make tests available.`,
      );

      let notebook: Contents.IModel | null = null;
      try {
        notebook = await contentsManager.get(notebookPath, { content: true });
      } catch (error) {
        throw new Error(
          `Error reading notebook at ${notebookPath} after auto-installing packages: ${JSON.stringify(error)}`,
        );
      }

      console.debug(
        `${logModule} Finished reading notebook content, writing to virtual filesystem and changing working directory to ${studentWorkingDirectory}...`,
        kernel.id,
      );

      await writeJsonToVirtualFilesystem(
        kernel,
        EmbeddedPythonCallbacks.studentTaskLocation,
        notebook.content,
        studentWorkingDirectory,
      );
      console.debug(
        `${logModule} Finished copying notebook to the virtual filesystem and changing working directory to ${studentWorkingDirectory}`,
        kernel.id,
      );
    }
  };

const trackSession = async (
  contentsManager: ContentsManager,
  panel: NotebookPanel,
  onKernelPrepared: () => void,
): Promise<void> => {
  const notebookPath = panel.context.path;
  const sessionContext = panel.sessionContext;

  // Start the kernel only after the context has applied the notebook's
  // kernelspec, so Pyodide is auto-selected rather than prompted for (CRT-399).
  try {
    await panel.context.ready;
  } catch (error) {
    console.error(
      `${logModule} Failed to load notebook context for`,
      notebookPath,
      error,
    );
    _setPackagesFailed(error);

    return;
  }

  sessionContext.initialize().catch((error) => {
    console.error(
      `${logModule} Failed to initialize session for`,
      notebookPath,
      error,
    );
  });

  if (gradingPanels.has(panel)) {
    return;
  }

  const install = autoInstallPackages(contentsManager, notebookPath);

  // the setup also runs for every restarted or new kernel
  return setupKernel(sessionContext, async (kernel) => {
    await install(kernel);
    onKernelPrepared();
  }).then(_setPackagesReady, (error) => {
    _setPackagesFailed(error);
    throw error;
  });
};

/**
 * Starts tracking the session of the given panel without ever rejecting.
 * Nothing awaits the tracking, so a failure (which is also reported through
 * `waitForPackagesReady`) would otherwise surface as an unhandled promise rejection.
 */
const trackSessionAndReportFailure = (
  contentsManager: ContentsManager,
  panel: NotebookPanel,
  onKernelPrepared: () => void,
): void => {
  trackSession(contentsManager, panel, onKernelPrepared).catch((error) => {
    console.error(
      `${logModule} Failed to set up the kernel of`,
      panel.context.path,
      error,
    );
  });
};

export const preInstallPackages = (
  _app: JupyterFrontEnd,
  contentsManager: ContentsManager,
  notebookTracker: INotebookTracker,
  onKernelPrepared: () => void,
): void => {
  notebookTracker.forEach((panel) =>
    trackSessionAndReportFailure(contentsManager, panel, onKernelPrepared),
  );

  notebookTracker.widgetAdded.connect((_, panel) => {
    trackSessionAndReportFailure(contentsManager, panel, onKernelPrepared);
  });
};

export const installPackagesWithLoadingState = async (
  app: JupyterFrontEnd,
  contentsManager: ContentsManager,
  notebookTracker: INotebookTracker,
  loadingStateManager: LoadingStateManager,
): Promise<void> => {
  await loadingStateManager.startLoading();

  preInstallPackages(app, contentsManager, notebookTracker, () => {
    loadingStateManager.recover().catch((error) => {
      console.error(`${logModule} Failed to restore the run buttons:`, error);
    });
  });

  waitForPackagesReady()
    .then(() => loadingStateManager.finishLoading(true))
    .catch((error) => {
      console.error(
        `${logModule} Error waiting for packages to be ready:`,
        error,
      );
      return loadingStateManager.finishLoading(false);
    });
};

export const installOtter = async (
  kernel: IKernelConnection,
): Promise<void> => {
  console.debug(`${logModule} Installing Otter Grader...`);
  await executePythonInKernel({
    kernel,
    // piplite installs Otter and its dependencies from the bundled wheels
    // (see pyodide-requirements.txt) before falling back to PyPI.
    // reinstall=True lets them replace packages that Pyodide preloads.
    code: `
import piplite
await piplite.install("otter-grader", reinstall=True)
      `,

    disposeOnDone: true,
  });
};

export const installNbConvert = async (
  kernel: IKernelConnection,
): Promise<void> => {
  console.debug(`${logModule} Installing nbconvert...`);
  await executePythonInKernel({
    kernel,
    // piplite (like micropip) by default installs all dependencies including tornado which is not mandatory,
    // especially for the codepaths we need. Since trying to install tornado in jupyterlite will fail,
    // we disable dependency installation and install the required dependencies manually below.
    // The list of dependencies can be seen here: https://github.com/jupyter/nbconvert/blob/main/pyproject.toml#L28
    code: `
import piplite

await piplite.install("nbconvert", deps=False)
await piplite.install("jupyter_client", deps=False)
      `,
    disposeOnDone: true,
  });

  console.debug(`${logModule} Installing remaining dependencies...`);
  await executePythonInKernel({
    kernel,
    // The versions come from the bundled wheels (see pyodide-requirements.txt)
    // or from Pyodide itself.
    code: `
import piplite

await piplite.install([
  "beautifulsoup4",
  "bleach",
  "defusedxml",
  "importlib_metadata",
  "jinja2",
  "jupyter_core",
  "jupyterlab_pygments",
  "MarkupSafe",
  "mistune",
  "nbformat",
  "packaging",
  "pandocfilters",
  "pygments",
  "traitlets",
  "tinycss2"
])
`,
    disposeOnDone: true,
  });

  console.debug(`${logModule} Creating nbclient mock...`);
  await executePythonInKernel(
    // make nbclient.exceptions available, copied from https://gist.github.com/bollwyvl/6b3cb4c46b1764c6d9ae1e5831f86d7a#file-nbconvert-in-jupyterlite-ipynb
    {
      kernel,
      code: `
import sys, types

noop = lambda *args, **kwargs: dict(args=args, kwargs=kwargs)
nbclient = types.ModuleType("nbclient")
nbclient.NotebookClient = nbclient.execute = noop
sys.modules["nbclient"] = nbclient
nbclient_exceptions = types.ModuleType("nbclient.exceptions")
nbclient_exceptions.CellExecutionError = noop
sys.modules["nbclient.exceptions"] = nbclient_exceptions
      `,
      disposeOnDone: true,
    },
  );

  console.debug(`${logModule} Patching nbclient for JupyterLite...`);
  await executePythonInKernel({
    kernel,
    // make nbconvert.preprocessors available without importing execute, copied from https://gist.github.com/bollwyvl/6b3cb4c46b1764c6d9ae1e5831f86d7a#file-nbconvert-in-jupyterlite-ipynb
    // this is because we cannot import the execute module in JupyterLite
    code: `
from importlib.util import find_spec
from pathlib import Path

nbconvert_dir = Path(find_spec("nbconvert").submodule_search_locations[0])
preprocessors = nbconvert_dir / "preprocessors" / "__init__.py"
preprocessors.write_text(
  preprocessors.read_text().replace('\\nfrom .execute', '\\n# from .execute')
)
`,
    disposeOnDone: true,
  });
};
