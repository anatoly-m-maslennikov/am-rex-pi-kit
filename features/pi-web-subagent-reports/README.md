# Readable Pi Web subagent reports

The patch against Pi Web 0.23.0 (`3e8d655b87823bc652154f357b269d9981085452`) shows a task name, status, and Markdown result preview. Raw metadata is behind **Show details**. It changes rendering only, not delivery or session storage.

From a clean Pi Web checkout, run `git apply --check /path/to/0001-readable-subagent-reports.patch` before applying it. It does not patch an already installed npm build. The patch includes the report rendering test.
