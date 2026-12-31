// Decode off the main thread. The sender keeps at most one frame in flight.
importScripts('./lib/jsQR.js')
self.onmessage=({data:{pixels,w,h}})=>{
 const result=self.jsQR(pixels,w,h,{inversionAttempts:'dontInvert'})
 self.postMessage(result?{data:result.data,location:result.location}:null)
}
self.postMessage('ready')
