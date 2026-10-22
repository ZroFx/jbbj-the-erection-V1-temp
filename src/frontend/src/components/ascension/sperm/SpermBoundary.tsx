import { Component, type ErrorInfo, type ReactNode } from "react";
import { markSceneReady } from "../../../lib/ascension/sceneReady";

interface Props {
  children: ReactNode;
  onError?: () => void;
}

/** Keeps a GL / shader failure from taking the page down; renders nothing instead. */
export class SpermBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // No swimmers will ever render; don't make the scene gate wait for them.
    markSceneReady("swimmers-far");
    markSceneReady("swimmers-mid");
    this.props.onError?.();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
