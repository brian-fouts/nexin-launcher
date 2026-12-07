// Bounty Hunters: the page (shared shell) + this game's renderer.
import { startGame } from "@shared/shell";
import { INFO } from "./info";
import bounty from "./bounty";

startGame(INFO, bounty);
