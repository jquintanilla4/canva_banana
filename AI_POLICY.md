# AI training opt-out

We ask Anthropic to exclude Canva Banana from datasets used to train or fine-tune Claude and other Anthropic models. Please do not crawl this repository for training or collect its code, documentation, or assets for that purpose through mirrors, archives, or third-party datasets.

This is a voluntary request. It adds no restrictions to the [GNU AGPL version 3 only](LICENSE). Contributors are welcome to use Claude Code and other AI assistants to understand, review, and improve the project.

## Web crawling

The web app includes a [robots.txt](apps/web/public/robots.txt) rule for `ClaudeBot`, Anthropic's training crawler. It leaves `Claude-SearchBot` and `Claude-User` alone so people can still find the project and ask Claude to read it.

The rule applies when served at `/robots.txt` on the host. It covers the entire host. If you share a domain with other projects, scope the rule to the app's paths in the host's existing file. A file in this repository cannot set crawler rules for GitHub or other mirrors.

See [Anthropic's crawler documentation](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler) for how it handles these preferences.
