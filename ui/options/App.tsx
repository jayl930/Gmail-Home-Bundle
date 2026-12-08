/** Options page. Layout and look wait on Jay's picks (canvas FkWTvtVV9oiPTXKFfe4rb9). */
import { useEffect } from 'preact/hooks';
import { account, accounts, init, log, onIntent, selectAccount } from '../../lib/options/store';

export function App() {
  useEffect(() => {
    let first = true;
    const off = onIntent((i) => {
      if (first) return;
      if (i.account && i.account !== account.peek() && accounts.peek().includes(i.account)) void selectAccount(i.account);
    });
    void init(new URLSearchParams(location.search).get('account')).then(() => (first = false));
    return off;
  }, []);
  return (
    <main>
      <h1>Settings</h1>
      <p>{account.value ?? 'No Gmail account seen yet'}</p>
      <p>{log.value.length} label changes</p>
    </main>
  );
}
