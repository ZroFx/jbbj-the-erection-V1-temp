import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MissionDialog } from "../components/MissionDialog";
import { ReadingHud } from "../components/ascension/ReadingHud";
import { useDialogStore } from "../lib/ui/dialogStore";
import { installDomShims } from "./mockInfra";
import { installMatchMedia } from "./testUtils";

/**
 * The "HOW HARD R U?" line left the landing hero and is now the headline of
 * the MISSION popup; the HUD readout is labelled ERECTION LEVEL.
 */

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  act(() => useDialogStore.setState({ missionOpen: false, tokenOpen: false }));
});
afterEach(() => cleanup());

describe("MissionDialog headline", () => {
  it("renders nothing while closed", () => {
    render(<MissionDialog />);
    expect(screen.queryByTestId("mission-dialog")).toBeNull();
    expect(document.querySelector('[data-ocid="mission.headline"]')).toBeNull();
  });

  it("shows HOW HARD R U? as the headline above the MISSION title when open", () => {
    act(() => useDialogStore.setState({ missionOpen: true }));
    render(<MissionDialog />);
    const dialog = screen.getByTestId("mission-dialog");
    const headline = dialog.querySelector<HTMLElement>(
      '[data-ocid="mission.headline"]',
    );
    expect(headline).not.toBeNull();
    expect(headline).toHaveTextContent("HOW HARD R U?");

    const title = within(dialog).getByRole("heading", { name: "MISSION" });
    expect(title).toBeInTheDocument();
    expect(
      (headline as HTMLElement).compareDocumentPosition(title) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Existing mission copy and close control are unchanged.
    expect(
      within(dialog).getByRole("button", { name: "Close mission" }),
    ).toBeInTheDocument();
    for (const step of ["Climb", "Pledge", "Deliver"]) {
      expect(
        within(dialog).getByRole("heading", { name: step }),
      ).toBeInTheDocument();
    }
  });
});

describe("ReadingHud label", () => {
  it("reads ERECTION LEVEL and never the old Timeline level text", () => {
    render(<ReadingHud mc={125_000} progress={0.3} />);
    expect(screen.getByText("ERECTION LEVEL")).toBeVisible();
    expect(screen.queryByText(/Timeline level/i)).toBeNull();
    expect(screen.getByTestId("current-mc")).toHaveAttribute(
      "aria-label",
      "Current market cap reading",
    );
  });
});
