import { Link, useLocation } from 'react-router-dom'
import { useRef } from 'react'
import { ArrowLeft } from 'lucide-react'
export function HealthBack() {
  const fromHealth = useRef(useLocation().state?.fromHealth)
  return (
    <Link to={fromHealth.current ? '/health' : '/today'}>
      <ArrowLeft size={15} /> {fromHealth.current ? '返回健康中心' : '返回今天'}
    </Link>
  )
}
