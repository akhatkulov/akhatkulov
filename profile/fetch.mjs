import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, 'data');
const outFile = path.join(dataDir, 'github.json');

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is not set — skipping fetch. Cards will use sample data.');
  process.exit(0);
}

const config = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));
const login = config.username;

async function graphql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'profile-cards-fetch',
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${text.slice(0, 500)}`);
  }
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors).slice(0, 500)}`);
  }
  return json.data;
}

const profileQuery = `
  query ($login: String!) {
    user(login: $login) {
      login
      name
      followers { totalCount }
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays { date contributionCount weekday }
          }
        }
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalRepositoryContributions
        restrictedContributionsCount
      }
    }
  }
`;

const reposQuery = `
  query ($login: String!, $cursor: String) {
    user(login: $login) {
      repositories(
        ownerAffiliations: OWNER
        isFork: false
        first: 50
        after: $cursor
        orderBy: { field: STARGAZERS, direction: DESC }
      ) {
        pageInfo { hasNextPage endCursor }
        nodes {
          name
          url
          description
          stargazerCount
          isPrivate
          pushedAt
          primaryLanguage { name }
          languages(first: 12, orderBy: { field: SIZE, direction: DESC }) {
            edges { size node { name } }
          }
        }
      }
    }
  }
`;

const profile = (await graphql(profileQuery, { login })).user;
if (!profile) throw new Error(`GitHub user not found: ${login}`);

const repos = [];
let cursor = null;
for (let page = 0; page < 10; page += 1) {
  const result = (await graphql(reposQuery, { login, cursor })).user.repositories;
  repos.push(...result.nodes);
  if (!result.pageInfo.hasNextPage) break;
  cursor = result.pageInfo.endCursor;
}

const publicRepos = repos.filter((r) => !r.isPrivate);

let stars = 0;
const languageSizes = new Map();
for (const repo of publicRepos) {
  stars += repo.stargazerCount;
  for (const edge of repo.languages.edges) {
    const name = edge.node.name;
    languageSizes.set(name, (languageSizes.get(name) ?? 0) + edge.size);
  }
}

const languages = [...languageSizes.entries()]
  .map(([name, size]) => ({ name, size }))
  .sort((a, b) => b.size - a.size);

const cc = profile.contributionsCollection;
const weeks = cc.contributionCalendar.weeks.map((week) =>
  week.contributionDays.map((d) => ({
    date: d.date,
    count: d.contributionCount,
    weekday: d.weekday,
  })),
);

const data = {
  fetchedAt: new Date().toISOString(),
  login: profile.login,
  name: profile.name,
  followers: profile.followers.totalCount,
  stars,
  repos: publicRepos.length,
  contributions: {
    total: cc.contributionCalendar.totalContributions,
    commits: cc.totalCommitContributions,
    pullRequests: cc.totalPullRequestContributions,
    issues: cc.totalIssueContributions,
    repositories: cc.totalRepositoryContributions,
    restricted: cc.restrictedContributionsCount,
    weeks,
  },
  languages,
};

await mkdir(dataDir, { recursive: true });
await writeFile(outFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8');

console.log(
  `Fetched @${login}: ${data.contributions.total} contributions, ${data.contributions.commits} commits, ` +
    `${data.contributions.pullRequests} PRs, ${data.stars} stars, ${data.repos} repos, ` +
    `${data.followers} followers, ${languages.length} languages.`,
);
