export interface HapCharacteristic {
  aid: number;
  iid: number;
  value?: unknown;
}

export interface HapAccessories {
  accessories: Array<{
    aid: number;
    services: Array<{ type: string; characteristics: Array<{ type: string; iid: number }> }>;
  }>;
}

const THERMOSTAT_SERVICE = "4A";
const HOMEKIT_UUID_SUFFIX = "-0000-1000-8000-0026BB765291";

const CHARACTERISTIC_TYPES = {
  action: "F",
  mode: "33",
  currentTemp: "11",
  targetTemp: "35",
} as const;

type Field = keyof typeof CHARACTERISTIC_TYPES;
export type CharacteristicIds = Record<Field, string>;

function shortType(type: string): string {
  return type.toUpperCase().replace(HOMEKIT_UUID_SUFFIX, "").replace(/^0+/, "");
}

export function findCharacteristicIds({ accessories }: HapAccessories): CharacteristicIds {
  for (const { aid, services } of accessories) {
    const service = services.find(({ type }) => shortType(type) === THERMOSTAT_SERVICE);
    if (!service) continue;
    const idOf = (field: Field) => {
      const wanted = CHARACTERISTIC_TYPES[field];
      const match = service.characteristics.find(({ type }) => shortType(type) === wanted);
      if (!match) throw new Error(`The thermostat does not report its ${field}`);
      return `${aid}.${match.iid}`;
    };
    return {
      action: idOf("action"),
      mode: idOf("mode"),
      currentTemp: idOf("currentTemp"),
      targetTemp: idOf("targetTemp"),
    };
  }
  throw new Error("The paired HomeKit device is not a thermostat");
}

export function readValues(
  ids: CharacteristicIds,
  characteristics: HapCharacteristic[],
): Partial<Record<Field, number>> {
  const values: Partial<Record<Field, number>> = {};
  for (const field of Object.keys(ids) as Field[]) {
    const match = characteristics.find(({ aid, iid }) => `${aid}.${iid}` === ids[field]);
    if (typeof match?.value === "number") values[field] = match.value;
  }
  return values;
}
