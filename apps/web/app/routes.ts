import { type RouteConfig, index, layout, route } from '@react-router/dev/routes';

export default [
  layout('components/site-layout.tsx', [
    index('routes/home.tsx'),
    route('cleanups', 'routes/cleanups.tsx'),
    route('cleanup/:id', 'routes/cleanup.tsx'),
    route('teams', 'routes/teams.tsx'),
    route('teams/:id', 'routes/team.tsx'),
    route('providers', 'routes/providers.tsx'),
    route('providers/:id', 'routes/provider.tsx'),
    route('impact', 'routes/impact.tsx'),
    route('ranking', 'routes/ranking.tsx'),
    route('areas/:id', 'routes/area.tsx'),
    route('about', 'routes/about.tsx'),
    route('download', 'routes/download.tsx'),
    route('*', 'routes/not-found.tsx'),
  ]),
] satisfies RouteConfig;
