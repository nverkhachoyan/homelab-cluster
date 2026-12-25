import { Component, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import type { PluginStatus } from "../../server/types.js";
import { errorMessage } from "../lib/format";
import { findPluginUi } from "../plugin";
import { Card } from "./Card";

function PluginError({ id, message }: { id: string; message: string }) {
  return (
    <Card icon={TriangleAlert} title={id}>
      <p className="card-error">{message}</p>
    </Card>
  );
}

class CardBoundary extends Component<{ id: string; children: ReactNode }, { error?: string }> {
  state: { error?: string } = {};

  static getDerivedStateFromError(err: unknown) {
    return { error: errorMessage(err, "This card crashed") };
  }

  render() {
    const { id, children } = this.props;
    return this.state.error ? <PluginError id={id} message={this.state.error} /> : children;
  }
}

export function PluginCards({ plugins }: { plugins: PluginStatus[] }) {
  return plugins.flatMap(({ id, error }) => {
    if (error) return <PluginError key={id} id={id} message={error} />;
    return (findPluginUi(id)?.cards ?? []).map((PluginCard, index) => (
      <CardBoundary key={`${id}-${index}`} id={id}>
        <PluginCard />
      </CardBoundary>
    ));
  });
}
