import { type RouteConfig, index, layout, route } from '@react-router/dev/routes';

export default [
  layout('components/site-layout.tsx', [
    index('routes/home.tsx'),
    route('download', 'routes/download.tsx'),
    route('*', 'routes/not-found.tsx'),
  ]),
] satisfies RouteConfig;
