// Bling My Grunt: the page (shared shell) + this game's renderer.
import { startGame } from "@shared/shell";
import { INFO } from "./info";
import bling from "./bling";

startGame(INFO, bling);
