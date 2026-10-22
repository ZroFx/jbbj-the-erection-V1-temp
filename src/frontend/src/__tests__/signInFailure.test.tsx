import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthControl } from "../components/shared/AuthControl";
import { SignInPrompt } from "../components/shared/SignInPrompt";
import { installDomShims, makeQueryClient } from "./mockInfra";

/**
 * Sign-in failure surface: a role="alert" message plus a "Try again" action in
 * both the header AuthControl and the inline SignInPrompt. Internet Identity is
 * replaced by a controllable state object, so this is component coverage of the
 * rendered failure UI, not a real II popup/failure.
 */

interface IdentityState {
  isAuthenticated: boolean;
  isInitializing: boolean;
  isLoggingIn: boolean;
  isLoginError: boolean;
  loginError: Error | undefined;
}

const hoisted = vi.hoisted(() => ({
  login: vi.fn(),
  state: {
    isAuthenticated: false,
    isInitializing: false,
    isLoggingIn: false,
    isLoginError: false,
    loginError: undefined,
  } as IdentityState,
}));

vi.mock("@caffeineai/core-infrastructure", async () => {
  const infra = (await import("./mockInfra")).infraModule;
  return {
    ...infra,
    useInternetIdentity: () => ({
      login: hoisted.login,
      clear: vi.fn(),
      identity: undefined,
      isLoginSuccess: false,
      loginStatus: hoisted.state.isLoginError ? "loginError" : "idle",
      ...hoisted.state,
    }),
  };
});

function setIdentity(patch: Partial<IdentityState>): void {
  Object.assign(hoisted.state, {
    isAuthenticated: false,
    isInitializing: false,
    isLoggingIn: false,
    isLoginError: false,
    loginError: undefined,
    ...patch,
  });
}

beforeEach(() => {
  installDomShims();
  setIdentity({});
  hoisted.login.mockClear();
});
afterEach(() => cleanup());

function renderControl() {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <AuthControl />
    </QueryClientProvider>,
  );
}

describe("AuthControl sign-in failure", () => {
  it("shows no alert while signed out without a failure", () => {
    renderControl();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("shows an alert with the failure and a Try again action that retries login", async () => {
    const user = userEvent.setup();
    setIdentity({
      isLoginError: true,
      loginError: new Error("User interrupted authentication"),
    });
    renderControl();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Sign-in didn't complete");
    expect(alert).toHaveTextContent("User interrupted authentication");
    const retry = within(alert).getByRole("button", { name: "Try again" });
    expect(hoisted.login).not.toHaveBeenCalled();

    await user.click(retry);
    expect(hoisted.login).toHaveBeenCalledTimes(1);
  });

  it("still shows the alert and retry when the error carries no detail message", () => {
    setIdentity({ isLoginError: true, loginError: undefined });
    renderControl();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Sign-in didn't complete");
    expect(
      within(alert).getByRole("button", { name: "Try again" }),
    ).toBeEnabled();
  });

  it("hides the failure while a new attempt is in progress", () => {
    setIdentity({
      isLoginError: true,
      isLoggingIn: true,
      loginError: new Error("old failure"),
    });
    renderControl();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Signing in" })).toBeDisabled();
  });
});

describe("SignInPrompt sign-in failure", () => {
  it("offers a plain Sign in button and no alert before any failure", () => {
    render(<SignInPrompt />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("shows an alert and relabels the primary action Try again, which retries login", async () => {
    const user = userEvent.setup();
    setIdentity({
      isLoginError: true,
      loginError: new Error("Popup closed"),
    });
    render(<SignInPrompt message="Sign in to continue." />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Sign-in didn't complete");
    expect(alert).toHaveTextContent("Popup closed");
    expect(screen.getByText("Sign in to continue.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(hoisted.login).toHaveBeenCalledTimes(1);
  });

  it("hides the failure and disables the button while retrying", () => {
    setIdentity({
      isLoginError: true,
      isLoggingIn: true,
      loginError: new Error("old failure"),
    });
    render(<SignInPrompt />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /Signing in/ })).toBeDisabled();
  });
});
