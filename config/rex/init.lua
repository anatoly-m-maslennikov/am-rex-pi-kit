-- New terminal tabs start in the focused pane's current directory.
local function focused_terminal_cwd()
  local info = rex.block.call("com.superlogical.terminal", "process", {})
  local foreground = info and info.foreground
  if not foreground then return nil end
  if foreground.cwd then return foreground.cwd end

  -- On this Mac, an exec-launched program can share login's foreground
  -- process group. Rex may report login, whose cwd it cannot inspect.
  if foreground.path ~= "/usr/bin/login" then return nil end
  local children = rex.exec({ "/usr/bin/pgrep", "-P", tostring(foreground.pid) }, { timeout = 1 })
  local pid = children and children.ok and children.stdout:match("^%s*(%d+)%s*$")
  if not pid then return nil end
  local cwd = rex.exec({ "/usr/sbin/lsof", "-a", "-p", pid, "-d", "cwd", "-Fn" }, { timeout = 1 })
  return cwd and cwd.ok and cwd.stdout:match("\nn(/[^\n]+)") or nil
end

rex.action{
  name = "new_tab_here",
  title = "New Tab in Current Folder",
  category = "Tab",
  run = function(ctx)
    local view, view_err = rex.session.view{}
    if not view then error(view_err, 0) end
    local next_tab
    for i, tab in ipairs(view.windows or {}) do
      if tab.window_id == view.active_window_id then
        next_tab = view.windows[i + 1]
        break
      end
    end
    local cwd
    if ctx.block_id then cwd = focused_terminal_cwd() end
    -- Activate on creation so the Mac client selects the new tab as it appears.
    local window, err = rex.session.new_window{
      focus = true,
      layout = rex.layout.block{
        flavor = "com.superlogical.terminal.shell",
        options = { cwd = cwd },
      },
    }
    if not window then error(err, 0) end
    local move_err
    if next_tab then
      local _
      _, move_err = rex.session.move_window{ window_id = window.window_id, before_window_id = next_tab.window_id }
    end
    local _, focus_err = rex.session.focus_window{ window_id = window.window_id }
    if move_err or focus_err then error(move_err or focus_err, 0) end
    return { window_id = window.window_id, block_ids = window.block_ids }
  end,
}

-- Pi Web is supervised by the macOS local.pi-web LaunchAgent, not a Rex tab.
rex.action{
  name = "start_pi_web",
  title = "Start Pi Web (All Saved Sessions)",
  category = "Pi",
  description = "Start the background Pi Web service without opening a tab.",
  run = function()
    local status = rex.exec({ "/usr/bin/curl", "--fail", "--silent", "--max-time", "2", "--output", "/dev/null",
      "http://127.0.0.1:30141/api/sessions" }, { timeout = 3 })
    if status and status.ok then return { already_running = true } end

    local result = rex.exec({ "/bin/sh", "-c",
      'exec /bin/launchctl kickstart "gui/$(/usr/bin/id -u)/local.pi-web"' }, { timeout = 5 })
    if not (result and result.ok) then
      error("Could not start local.pi-web. Check ~/Library/Logs/pi-web.error.log and the LaunchAgent.", 0)
    end
    return { start_requested = true }
  end,
}

rex.action{
  name = "preview_archived_pi",
  title = "Preview Archived Pi Sessions",
  category = "Pi",
  description = "List saved Pi conversations not already open in Rex. Does not reopen them.",
  run = function(ctx)
    local home = assert(os.getenv("HOME"), "HOME is not set on the Rex server")
    local session = assert(ctx.session_id, "Select a Rex session first")
    local window, err = rex.session.new_window{
      window_label = "Archived Pi Preview",
      layout = rex.layout.block{
        flavor = "com.superlogical.terminal.shell",
        options = {
          command = { home .. "/.config/rex/scripts/rex-restore-pi", "-s", session },
          exit = { on_completion = false },
        },
      },
    }
    if err then error(err, 0) end
    return { window_id = window.window_id, block_ids = window.block_ids }
  end,
}

-- Resolve relative to this file, not the Rex server's working directory.
local config_dir = assert(debug.getinfo(1, "S").source:match("^@?(.*)/[^/]+$"))
dofile(config_dir .. "/keybindings.lua")
