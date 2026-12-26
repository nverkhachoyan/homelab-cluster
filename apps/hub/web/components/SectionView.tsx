import { TriangleAlert } from "lucide-react";
import type { ReactElement } from "react";
import type { HubStatus, PluginStatus } from "../../server/types.js";
import { findPluginSection, findPluginUi } from "../plugin";
import { SECTIONS, type SectionId } from "../sections";
import { Boundary } from "./Boundary";
import { Card } from "./Card";
import { ConnectionsCard, ServicesCard } from "./SystemCards";
import { TileSectionContext } from "./Tile";

function PluginError({ id, message }: { id: string; message: string }) {
  return (
    <Card icon={TriangleAlert} title={id}>
      <p className="card-error">{message}</p>
    </Card>
  );
}

function listCards({ id, error }: PluginStatus): ReactElement[] {
  if (error) return [<PluginError key={id} id={id} message={error} />];
  return (findPluginUi(id)?.cards ?? []).map((PluginCard, index) => (
    <Boundary
      key={`${id}-${index}`}
      fallback={(message) => <PluginError id={id} message={message} />}
    >
      <PluginCard />
    </Boundary>
  ));
}

function Tiles({ plugins }: { plugins: PluginStatus[] }) {
  const inSectionOrder = SECTIONS.flatMap((section) =>
    plugins.filter(({ id }) => findPluginSection(id) === section.id),
  );
  return (
    <div className="tiles">
      {inSectionOrder.flatMap(({ id, error }) =>
        ((!error && findPluginUi(id)?.tiles) || []).map((PluginTile, index) => (
          <Boundary key={`${id}-${index}`} fallback={() => null}>
            <TileSectionContext value={findPluginSection(id)}>
              <PluginTile />
            </TileSectionContext>
          </Boundary>
        )),
      )}
    </div>
  );
}

/** Two columns that fill independently, so a tall card leaves no gap beside it. One on phones. */
function Columns({ cards }: { cards: ReactElement[] }) {
  const cells = cards.map((card, index) => (
    <div key={card.key} className="cell" style={{ order: index }}>
      {card}
    </div>
  ));
  if (cells.length === 1) return <div className="columns">{cells}</div>;
  return (
    <div className="columns">
      <div className="column">{cells.filter((_, index) => index % 2 === 0)}</div>
      <div className="column">{cells.filter((_, index) => index % 2 === 1)}</div>
    </div>
  );
}

export function SectionView({ section, status }: { section: SectionId; status: HubStatus }) {
  const cards = status.plugins
    .filter(({ id }) => findPluginSection(id) === section)
    .flatMap(listCards);
  if (section === "system") cards.push(<ConnectionsCard key="connections" />);

  return (
    <main className="content">
      {section === "overview" && <Tiles plugins={status.plugins} />}
      {cards.length > 0 && <Columns cards={cards} />}
      {section === "overview" && status.links.length > 0 && <ServicesCard links={status.links} />}
    </main>
  );
}
