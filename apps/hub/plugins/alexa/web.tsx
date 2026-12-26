import { Radio } from "lucide-react";
import type { PluginUi } from "../../web/sdk";
import { EchoCard } from "./EchoCard";

export default { icon: Radio, section: "devices", cards: [EchoCard] } satisfies PluginUi;
