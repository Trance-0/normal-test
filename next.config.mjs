const config = {
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{ source: '/(.*)', headers: [
      {key:'Referrer-Policy', value:'no-referrer'},
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'Content-Security-Policy', value:"frame-ancestors 'self' https://index.trance-0.com http://localhost:3000 http://127.0.0.1:3000 http://127.0.0.1:3210 http://localhost:3210; object-src 'none'; base-uri 'self'"},
    ] }]
  }
}
export default config
