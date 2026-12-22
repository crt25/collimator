import "@testing-library/jest-dom";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/__tests__/helpers/render-with-providers";
import Select from "@/components/form/Select";

const renderSelect = () =>
  renderWithProviders(
    <Select
      testID="solution-select"
      label={{ id: "test.solutionSelectLabel", defaultMessage: "Displaying" }}
      options={[
        { value: "task", label: "Task" },
        { value: "11", label: "Reference" },
      ]}
      value="task"
    />,
  );

describe("Select", () => {
  it("links the visible label to the styled trigger", () => {
    renderSelect();

    const trigger = screen.getByTestId("solution-select");
    expect(screen.getByText("Displaying")).toHaveAttribute("for", trigger.id);
  });

  it("keeps a trigger id given by the caller", () => {
    renderWithProviders(
      <Select
        testID="solution-select"
        label={{ id: "test.solutionSelectLabel", defaultMessage: "Displaying" }}
        options={[
          { value: "task", label: "Task" },
          { value: "11", label: "Reference" },
        ]}
        value="task"
        ids={{ trigger: "custom-trigger" }}
      />,
    );

    expect(screen.getByTestId("solution-select")).toHaveAttribute(
      "id",
      "custom-trigger",
    );
    expect(screen.getByText("Displaying")).toHaveAttribute(
      "for",
      "custom-trigger",
    );
  });

  it("does not wrap the styled trigger in another label", () => {
    renderSelect();

    expect(screen.getByTestId("solution-select").closest("label")).toBeNull();
  });
});
