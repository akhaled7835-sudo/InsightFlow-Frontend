import { ImageResponse } from 'next/og'

export const size = {
  width: 512,
  height: 512,
}
export const contentType = 'image/png'

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #2563eb 0%, #0f172a 100%)',
          borderRadius: '112px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            gap: '28px',
            height: '240px',
          }}
        >
          <div style={{ width: '44px', height: '115px', background: '#ffffff', borderRadius: '14px' }} />
          <div style={{ width: '44px', height: '220px', background: '#38bdf8', borderRadius: '14px' }} />
          <div style={{ width: '44px', height: '165px', background: '#ffffff', borderRadius: '14px' }} />
        </div>
      </div>
    ),
    { ...size }
  )
}