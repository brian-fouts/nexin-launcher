// Castle Squabble: the page (shared shell) + this game's renderer.
import { startGame } from "@shared/shell";
import { INFO } from "./info";
import castle from "./castle";

startGame(INFO, castle);
