import { ENV } from "./config/env.js";
import { startServer } from "./api/server.js";

startServer(ENV.PORT);
