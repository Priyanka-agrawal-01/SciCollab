import { Link } from 'react-router-dom';

const Logo = ({ to = '/' }) => (
  <Link to={to} className="inline-flex min-h-[44px] items-center gap-2.5 rounded-xl">
    <img src="/favicon.svg" alt="" className="h-8 w-8" />
    <span className="text-xl font-semibold tracking-title">SciCollab</span>
  </Link>
);

export default Logo;
