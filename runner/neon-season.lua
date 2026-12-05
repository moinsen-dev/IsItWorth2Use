local nk = require("nakama")
-- Trusted lab adapter. The season comes from the game's league catalog.
local function sync(ctx, raw)
  if ctx.user_id and ctx.user_id ~= "" then error("server-only adapter") end
  local p = nk.json_decode(raw)
  assert(string.match(p.season, "^[%w_-]+$"))
  local board = "neon_practice_" .. p.season
  nk.leaderboard_create(board, true, "desc", "set")
  if p.players then
    assert(#p.players == 2 and p.match_id)
    for _, player in ipairs(p.players) do
      nk.leaderboard_record_write(board, player.owner, player.name, player.score, 0,
        {season=p.season, match_id=p.match_id})
    end
  end
  return nk.json_encode({board=board})
end
nk.register_rpc(sync, "neon_practice_result")
