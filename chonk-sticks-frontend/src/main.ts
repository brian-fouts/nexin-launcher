// Chonk Sticks: the page (shared shell) + this game's renderer.
import { startGame } from "@shared/shell";
import { INFO } from "./info";
import chonk from "./chonk";

startGame(INFO, chonk);
