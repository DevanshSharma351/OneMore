import '@onemore/ui/base.css';
// Keep v1 receipt QRs issued when the verifier lived at the root.
if (location.search || location.hash) {
  location.replace('/receipt/' + location.search + location.hash);
}
