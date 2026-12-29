/*
  Where the API lives.

  Local run (exam-server.exe on the same machine): leave this empty. The page calls
  /api/... on its own origin.

  GitHub Pages: put the public address of the home server here, including the scheme and
  the port if it is not 80/443, and no trailing slash:

      window.HCUNG_API = 'https://study.example.com:8787';

  How to expose a home server so this works is in CACH_CHAY.md, section "Đưa web lên
  GitHub Pages". When the server is off, the page detects the failed request and shows the
  maintenance screen with the message the operator set in the admin panel.
*/
window.HCUNG_API = '';
