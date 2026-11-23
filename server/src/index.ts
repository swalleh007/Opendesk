import "dotenv/config";
import { createApp } from "./app.js";
import { processDueFollowUps } from "./routes/followUps.js";

const port = Number(process.env.PORT || 4000);
createApp().listen(port, () => {
  console.log(`Opendesk API listening on http://localhost:${port}`);
});

setInterval(() => {
  processDueFollowUps().catch((error) => console.error("Failed to process scheduled follow-ups", error));
}, 60_000);
