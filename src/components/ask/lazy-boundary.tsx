"use client";

import { Component, type ReactNode } from "react";

/**
 * Catches a part whose code failed to load (a lost chunk, an offline tab), so one failed on-demand part never takes the conversation down.
 * `fallback` gets a `retry` that clears the failure and tries the children again.
 */
export class LazyBoundary extends Component<{ fallback: (retry: () => void) => ReactNode; onError?: () => void; /** When this changes while failed, the failure is cleared and the children tried again. A boundary that has not failed is left alone. */ resetKey?: unknown; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError?.();
  }
  override componentDidUpdate(prev: { resetKey?: unknown }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  private retry = () => this.setState({ failed: false });
  override render() {
    return this.state.failed ? this.props.fallback(this.retry) : this.props.children;
  }
}
