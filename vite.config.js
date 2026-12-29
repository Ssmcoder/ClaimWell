const local={target:'http://127.0.0.1:8743',changeOrigin:true,configure:proxy=>proxy.on('proxyReq',req=>req.setHeader('origin','http://127.0.0.1:8743'))}
export default {worker:{format:'es'},build:{chunkSizeWarningLimit:1200},server:{proxy:{'/v1':local,'/api':local}}}
