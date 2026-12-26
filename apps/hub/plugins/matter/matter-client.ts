import { errorMessage } from "../../server/sdk.js";

const REQUEST_TIMEOUT_MS = 30_000;
const MESSAGE_ID = "1";
const ATTEMPTS = 3;

interface ServerMessage {
  message_id?: string;
  result?: unknown;
  error_code?: number;
  details?: string;
}

export interface MatterCommand {
  nodeId: number;
  endpoint: number;
  cluster: number;
  name: string;
  payload?: Record<string, unknown>;
}

export interface MatterClient {
  /** Reads attributes by path, `endpoint/cluster/attribute`. */
  read(nodeId: number, paths: string[]): Promise<Record<string, unknown>>;
  invoke(command: MatterCommand): Promise<void>;
}

export function toNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

/** Messages can get lost on a weak link, so try a few times. */
export async function retry<T>(task: () => Promise<T>, isWanted = () => true): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await task();
    } catch (err) {
      if (attempt === ATTEMPTS || !isWanted()) throw err;
    }
  }
}

/** The server refuses commands to a part of a device it has not loaded yet. */
export function isUnknownEndpoint(err: unknown): boolean {
  return /endpoint \d+ does not exist/i.test(errorMessage(err));
}

/** Talks to the Open Home Foundation Matter Server. Every request opens its own connection. */
export function createMatterClient(url: string): MatterClient {
  const request = (command: string, args: Record<string, unknown>) =>
    new Promise<unknown>((resolve, reject) => {
      const socket = new WebSocket(url);
      const finish = (settle: () => void) => {
        clearTimeout(timer);
        socket.close();
        settle();
      };
      const fail = (message: string) => finish(() => reject(new Error(message)));
      const timer = setTimeout(() => fail("The device did not answer in time"), REQUEST_TIMEOUT_MS);

      socket.addEventListener("open", () =>
        socket.send(JSON.stringify({ message_id: MESSAGE_ID, command, args })),
      );
      socket.addEventListener("error", () => fail("Could not reach the Matter server"));
      socket.addEventListener("close", () => fail("The Matter server closed the connection"));
      socket.addEventListener("message", ({ data }) => {
        const message = JSON.parse(String(data)) as ServerMessage;
        if (message.message_id !== MESSAGE_ID) return;
        if (message.error_code === undefined) finish(() => resolve(message.result));
        else fail(message.details || `Matter error ${message.error_code}`);
      });
    });

  return {
    async read(nodeId, paths) {
      const result = await request("read", { node_id: nodeId, attribute_paths: paths });
      return (result as { attributes: Record<string, unknown> }).attributes;
    },
    async invoke({ nodeId, endpoint, cluster, name, payload = {} }) {
      await request("device_command", {
        node_id: nodeId,
        endpoint_id: endpoint,
        cluster_id: cluster,
        command_name: name,
        payload,
      });
    },
  };
}
