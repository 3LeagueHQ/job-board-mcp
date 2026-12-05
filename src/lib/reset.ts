import { resetBoards } from "./ats/boards";
import { resetLimiter } from "./ats/limit";
import { resetResolvedBoards } from "./jobs/service";

export function resetForTests(): void {
  resetBoards();
  resetLimiter();
  resetResolvedBoards();
}
