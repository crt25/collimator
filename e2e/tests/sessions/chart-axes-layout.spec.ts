/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { openShapes } from "./chart-axes-helpers";

type Box = { left: number; top: number; width: number; height: number };

/** The boxes of the two selects, the chart, and the row around each select. */
const layoutOf = (page: Page) =>
  page.evaluate(() => {
    const box = (element: Element): Box => {
      const { left, top, width, height } = element.getBoundingClientRect();

      return { left, top, width, height };
    };
    const byId = (id: string): HTMLElement =>
      document.querySelector(`[data-testid='${id}']`)!;
    const rowOf = (element: Element): { box: Box; justify: string } => {
      let row: Element | null = element;
      while (row && getComputedStyle(row).justifyContent === "normal") {
        row = row.parentElement;
      }

      return {
        box: box(row!),
        justify: getComputedStyle(row!).justifyContent,
      };
    };

    return {
      y: box(byId("analysis-y-axis")),
      x: box(byId("analysis-x-axis")),
      chart: box(byId("analysis-chart")),
      yRow: rowOf(byId("analysis-y-axis")),
      xRow: rowOf(byId("analysis-x-axis")),
    };
  });

/** What the page draws for the two axis lines: the two boxes after the plot. */
const linesOf = (page: Page) =>
  page.evaluate(() => {
    const wrapper = document.querySelector("[data-testid='analysis-chart']")!;
    const probe = document.createElement("div");
    probe.style.color = "var(--foreground-color)";
    document.body.appendChild(probe);
    const foreground = getComputedStyle(probe).color;
    probe.remove();
    // the children are: the plot, the x line, the y line and the tooltip box
    const [, x, y] = [...wrapper.children];
    const read = (element: Element) => {
      const style = getComputedStyle(element);
      const head = getComputedStyle(element, "::before");
      const { left, top, width, height } = element.getBoundingClientRect();
      const box = wrapper.getBoundingClientRect();

      return {
        position: style.position,
        left: style.left,
        right: style.right,
        top: style.top,
        bottom: style.bottom,
        width: style.width,
        height: style.height,
        borderTop: [style.borderTopWidth, style.borderTopColor],
        borderRight: [style.borderRightWidth, style.borderRightColor],
        borderLeft: [style.borderLeftWidth, style.borderLeftColor],
        borderBottom: [style.borderBottomWidth, style.borderBottomColor],
        head: {
          content: head.content,
          position: head.position,
          top: [head.borderTopWidth, head.borderTopColor],
          right: [head.borderRightWidth, head.borderRightColor],
          bottom: [head.borderBottomWidth, head.borderBottomColor],
          left: [head.borderLeftWidth, head.borderLeftColor],
        },
        offset: {
          left: left - box.left,
          top: top - box.top,
          right: box.right - (left + width),
          bottom: box.bottom - (top + height),
        },
      };
    };

    return { foreground, x: read(x), y: read(y) };
  });

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the selects and the lines of the axes", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts the y select above the chart and the x select below it, as wide as the chart", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    await expect(page.getByTestId("analysis-chart")).toBeVisible();

    const { x, y, chart } = await layoutOf(page);

    expect(y.top + y.height).toBeLessThanOrEqual(chart.top);
    expect(chart.top + chart.height).toBeLessThanOrEqual(x.top);
    for (const select of [x, y]) {
      expect(Math.round(select.left)).toBe(Math.round(chart.left));
      expect(Math.round(select.width)).toBe(Math.round(chart.width));
    }
  });

  test("lets each select fill the row around it, the x row pushing to the right and the y row to the left", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    await expect(page.getByTestId("analysis-chart")).toBeVisible();

    const { x, y, xRow, yRow } = await layoutOf(page);

    expect(xRow.justify).toBe("flex-end");
    expect(yRow.justify).toBe("flex-start");
    expect(Math.round(x.left)).toBe(Math.round(xRow.box.left));
    expect(Math.round(x.width)).toBe(Math.round(xRow.box.width));
    expect(Math.round(y.left)).toBe(Math.round(yRow.box.left));
    expect(Math.round(y.width)).toBe(Math.round(yRow.box.width));
  });

  test("draws the x axis along the bottom of the chart and the y axis along its left edge, each a one pixel line in the colour of the text with an arrowhead", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    await expect(page.getByTestId("analysis-chart")).toBeVisible();

    const { foreground, x, y } = await linesOf(page);

    expect(x.position).toBe("absolute");
    expect(x.height).toBe("8px");
    expect(x.bottom).toBe("0px");
    expect(x.borderTop).toEqual(["1px", foreground]);
    expect(x.head.content).toBe('""');
    expect(x.head.left[1]).toBe(foreground);
    expect(x.head.top[0]).toBe("8px");
    expect(x.head.bottom[0]).toBe("8px");
    expect(Number.parseFloat(x.head.left[0])).toBeGreaterThanOrEqual(13);
    expect(x.head.right[0]).toBe("0px");

    expect(y.position).toBe("absolute");
    expect(y.width).toBe("8px");
    expect(y.left).toBe("0px");
    expect(y.borderRight).toEqual(["1px", foreground]);
    expect(y.head.content).toBe('""');
    expect(y.head.bottom[1]).toBe(foreground);
    expect(y.head.left[0]).toBe("8px");
    expect(y.head.right[0]).toBe("8px");
    expect(Number.parseFloat(y.head.bottom[0])).toBeGreaterThanOrEqual(13);
    expect(y.head.top[0]).toBe("0px");
  });

  test("stops each axis line half a rem short of the other one so that they do not cross", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    await expect(page.getByTestId("analysis-chart")).toBeVisible();

    const { x, y } = await linesOf(page);

    expect(x.left).toBe("8px");
    expect(x.offset.left).toBe(8);
    expect(x.offset.bottom).toBe(0);
    expect(x.offset.right).toBe(0);
    expect(y.bottom).toBe("8px");
    expect(y.offset.bottom).toBe(8);
    expect(y.offset.left).toBe(0);
    expect(y.offset.top).toBe(0);
  });
});
