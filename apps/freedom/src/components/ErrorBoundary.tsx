import { Component, type ReactNode } from "react";

/** Catches a render error anywhere below, so a bug shows a plain message instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="boot" role="alert">
        <div>
          <p>Something went wrong, and this page couldn't be shown.</p>
          <p>Your last saved plan is safe in the Kumiren folder; nothing was changed or deleted. Reload the page to try again.</p>
          <button type="button" className="btn" onClick={() => location.reload()}>
            Reload the page
          </button>
        </div>
      </div>
    );
  }
}
