import { definePlugin, z } from "../../server/sdk.js";
import { FrigateFeed } from "./activity.js";

export default definePlugin({
  settings: z.strictObject({
    topicPrefix: z.string().default("frigate"),
    doorbell: z
      .strictObject({
        camera: z.string(),
        label: z.string(),
        message: z.string().default("Someone is at the front door"),
      })
      .optional(),
  }),

  setup({ settings, mqtt, log, notify }) {
    const feed = new FrigateFeed({ ...settings, mqtt, log, notify });

    return {
      routes(app) {
        app.get("/activity", (c) => c.json(feed.getActivity()));
        app.get("/snapshots/:camera/:label", (c) => {
          const image = feed.getSnapshotImage(c.req.param("camera"), c.req.param("label"));
          if (!image) return c.json({ error: "snapshot not found" }, 404);
          return c.body(new Uint8Array(image), 200, {
            "Content-Type": "image/jpeg",
            "Cache-Control": "private, max-age=3600",
            "X-Content-Type-Options": "nosniff",
          });
        });
      },
    };
  },
});
