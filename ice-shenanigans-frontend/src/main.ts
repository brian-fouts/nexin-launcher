// Ice Shenanigans: the page (shared shell) + this game's renderer.
import { startGame } from "@shared/shell";
import { INFO } from "./info";
import escape from "@shared/escape/escape";
import { icePreload } from "@shared/escape/iceLoading";

startGame(INFO, escape, { onOpen: () => icePreload.start() }); // the 3D board loads while you wait in the lobby
