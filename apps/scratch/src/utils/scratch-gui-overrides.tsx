/* eslint-disable @typescript-eslint/no-explicit-any */
import MonitorContainer from "@scratch-submodule/packages/scratch-gui/src/containers/monitor.jsx";

let areMonitorsOverridden = false;

/**
 * Makes the stage box of a variable that the user may not change view-only,
 * according to vm.isVariableReadOnly. `inert` blocks mouse and keyboard:
 * dragging, the context menu, the slider, list editing and import/export.
 */
export const overrideVariableMonitors = (): void => {
  if (areMonitorsOverridden) {
    return;
  }
  areMonitorsOverridden = true;

  // the container is injectIntl(connect(...)(Monitor)) and exposes the Monitor class as WrappedComponent
  const MonitorClass = (MonitorContainer as any).WrappedComponent;
  const originalRender = MonitorClass.prototype.render;

  MonitorClass.prototype.render = function (this: any) {
    const renderedMonitor = originalRender.call(this);
    const isReadOnly = this.props.vm?.isVariableReadOnly?.(this.props.id);

    // React 18 only renders inert when it is the string "", its types want a boolean
    const inertAttribute: object = isReadOnly ? { inert: "" } : {};

    return <div {...inertAttribute}>{renderedMonitor}</div>;
  };
};
