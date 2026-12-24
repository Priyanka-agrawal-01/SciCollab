const COLORS = ['#1f6feb', '#111316', '#08794a', '#c93200', '#8a4b00', '#0b6e80'];

// The same person always gets the same colour
const colorOf = (id = '') => (
  COLORS[[...String(id)].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 45) % COLORS.length]
);

const Avatar = ({ id, name = '?', color, className = 'h-9 w-9 text-xs' }) => (
  <span
    aria-hidden="true"
    className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white ${className}`}
    style={{ backgroundColor: color || colorOf(id || name) }}
  >
    {name.slice(0, 1).toUpperCase()}{name.slice(1, 2).toLowerCase()}
  </span>
);

export default Avatar;
