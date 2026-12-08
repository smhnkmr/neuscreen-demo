import "dotenv/config";
import { app } from "./app.js";

const PORT = process.env.PORT || 3001;

const server = app.listen(PORT, () => {
  console.log(`neuscreen API running on port ${PORT}`);
});

// Graceful shutdown
const shutdown = () => {
  console.log("Shutting down...");
  server.close();
  process.exit(0);
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
