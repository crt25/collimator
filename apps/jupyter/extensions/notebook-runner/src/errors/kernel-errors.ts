/**
 * Thrown when cells are to be run in a notebook that has no kernel.
 */
export class NoKernelError extends Error {
  constructor(public readonly notebookPath: string) {
    super(`The notebook ${notebookPath} has no kernel`);
    this.name = new.target.name;
  }
}

/**
 * Thrown when code executed in a kernel raises a Python exception.
 */
export class PythonExecutionError extends Error {
  constructor(
    public readonly ename: string,
    public readonly evalue: string,
  ) {
    super(`Error executing code: ${ename}: ${evalue}`);
    this.name = new.target.name;
  }
}
