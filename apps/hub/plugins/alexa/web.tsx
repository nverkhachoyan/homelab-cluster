import { Radio } from "lucide-react";
import type { PluginUi } from "../../web/sdk";
import { EchoCard } from "./EchoCard";
import { SmartHomeCard } from "./SmartHomeCard";

export default { icon: Radio, cards: [EchoCard, SmartHomeCard] } satisfies PluginUi;
