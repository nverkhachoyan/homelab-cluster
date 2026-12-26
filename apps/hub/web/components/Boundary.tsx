import { Component, type ReactNode } from "react";
import { errorMessage } from "../lib/format";

interface BoundaryProps {
  fallback(message: string): ReactNode;
  children: ReactNode;
}

/** Keeps a crash in one plugin away from the rest of the dashboard. */
export class Boundary extends Component<BoundaryProps, { error?: string }> {
  state: { error?: string } = {};

  static getDerivedStateFromError(err: unknown) {
    return { error: errorMessage(err, "This card crashed") };
  }

  render() {
    const { fallback, children } = this.props;
    return this.state.error ? fallback(this.state.error) : children;
  }
}
