"""Works out the search ways of every Fang map (fang_search) and writes their files: python -m arcade.tools.fang_ways"""
from arcade.games import fang_maps, fang_search

if __name__ == "__main__":
    for m in fang_maps.MAPS.values():
        for spot, w in fang_search.write_file(m).items():
            print(m["id"], spot, f"{w.length:.1f} m of {fang_search.SEARCH_S * fang_search.HERO_SPEED:.0f}", "whole" if w.whole else
                  f"stays open, {len(w.missed)} places missed")
