import { Fragment } from 'react';

// A path that breaks after a "/": each part is a box of its own, so it moves to
// the next line whole, and breaks inside only where a whole line cannot hold it
// (K.C39). The text is the path as it is.
export function PathText({ path }: { path: string }) {
  const parts = path.split('/');
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          <span className="kat__part">{i < parts.length - 1 ? `${part}/` : part}</span>
          <wbr />
        </Fragment>
      ))}
    </>
  );
}
