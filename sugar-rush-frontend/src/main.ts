// Shroom World: the page (shared shell) + this game's renderer.
import { startGame } from "@shared/shell";
import { INFO } from "./info";
import escape from "@shared/escape/escape";

startGame(INFO, escape);
