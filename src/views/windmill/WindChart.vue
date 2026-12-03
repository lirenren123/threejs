<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import * as d3 from 'd3'

const props = defineProps<{
  unitKey: string  // G1029 / G1030 / G1031
}>()

const svgRef = ref<SVGSVGElement | null>(null)
const tooltipRef = ref<HTMLDivElement | null>(null)

// 可见系列（跟原项目一致，默认全开）
const visible = ref({ speed: true, load: true, theory: true })

// 原项目的固定演示数据
const chartData = {
  speed: [2, 8, 11, 17, 21, 22, 21, 22, 30],
  load: [13, 14, 19, 25, 28, 28, 32, 34, 40],
  theory: [21, 22, 27, 32, 35, 35, 39, 41, 47],
}
const colors = { speed: '#9ce1cc', load: '#409dca', theory: '#c7bbdc' } as const

function drawChart() {
  const svgEl = svgRef.value
  const tip = tooltipRef.value
  if (!svgEl) return

  const svg = d3.select(svgEl)
  svg.selectAll('*').remove()

  const W = 380
  const H = 245
  const m = { l: 31, r: 9, t: 8, b: 31 }

  const x = d3.scaleLinear().domain([0, 24]).range([m.l, W - m.r])
  const y = d3.scaleLinear().domain([0, 60]).range([H - m.b, m.t])

  // 渐变填充
  const defs = svg.append('defs')
  Object.keys(colors).forEach((k) => {
    const colorKey = k as keyof typeof colors
    const g = defs
      .append('linearGradient')
      .attr('id', 'wind-fill-' + k)
      .attr('x1', 0).attr('y1', 0)
      .attr('x2', 0).attr('y2', 1)
    g.append('stop')
      .attr('stop-color', colors[colorKey])
      .attr('stop-opacity', k === 'speed' ? 0.4 : 0.13)
    g.append('stop')
      .attr('offset', '100%')
      .attr('stop-color', colors[colorKey])
      .attr('stop-opacity', 0.015)
  })

  // 横向网格线
  svg
    .append('g')
    .selectAll('line')
    .data(d3.range(0, 61, 10))
    .join('line')
    .attr('x1', m.l).attr('x2', W - m.r)
    .attr('y1', (d) => y(d))
    .attr('y2', (d) => y(d))
    .attr('stroke', '#49718b')
    .attr('stroke-opacity', 0.4)
    .attr('stroke-width', 0.6)

  // 纵向网格线
  svg
    .append('g')
    .selectAll('line')
    .data(d3.range(0, 25, 3))
    .join('line')
    .attr('x1', (d) => x(d))
    .attr('x2', (d) => x(d))
    .attr('y1', m.t)
    .attr('y2', H - m.b)
    .attr('stroke', '#275a7b')
    .attr('stroke-opacity', 0.5)
    .attr('stroke-width', 0.7)

  // X 轴
  svg
    .append('g')
    .attr('transform', `translate(0,${H - m.b})`)
    .call(
      d3.axisBottom(x)
        .tickValues(d3.range(0, 24, 3))
        .tickFormat((d) => d + ':00')
        .tickSize(0)
        .tickPadding(11),
    )
    .call((g) => g.select('.domain').attr('stroke', '#738ba5'))

  // Y 轴
  svg
    .append('g')
    .attr('transform', `translate(${m.l},0)`)
    .call(
      d3.axisLeft(y)
        .ticks(6)
        .tickFormat((d) => (d === 0 ? '00' : String(d)))
        .tickSize(0)
        .tickPadding(12),
    )
    .call((g) => g.select('.domain').remove())

  svg.selectAll('.tick text')
    .attr('fill', '#c2cee0')
    .attr('font-size', 11)
    .attr('font-family', 'Arial')

  // 不同风机的倍率（跟原项目一致）
  const mult = props.unitKey === 'G1030' ? 1.07 : props.unitKey === 'G1031' ? 0.92 : 1

  // 绘制三条曲线
  ;(Object.keys(chartData) as (keyof typeof chartData)[]).forEach((k) => {
    if (!visible.value[k]) return
    const pts = chartData[k].map((v, i) => ({ x: i * 3, y: v * mult }))

    svg
      .append('path')
      .datum(pts)
      .attr(
        'd',
        d3.area<{ x: number; y: number }>()
          .x((d) => x(d.x))
          .y0(y(0))
          .y1((d) => y(d.y))
          .curve(d3.curveMonotoneX) as unknown as string,
      )
      .attr('fill', `url(#wind-fill-${k})`)

    svg
      .append('path')
      .datum(pts)
      .attr(
        'd',
        d3.line<{ x: number; y: number }>()
          .x((d) => x(d.x))
          .y((d) => y(d.y))
          .curve(d3.curveMonotoneX) as unknown as string,
      )
      .attr('fill', 'none')
      .attr('stroke', colors[k])
      .attr('stroke-width', 1.4)
  })

  // 当前时间标记（9:00 位置）
  const marker = svg.append('g')
  marker
    .append('line')
    .attr('x1', x(9)).attr('x2', x(9))
    .attr('y1', m.t).attr('y2', H - m.b)
    .attr('stroke', '#72c4d56e')
    .attr('stroke-dasharray', '2 4')
  marker
    .append('circle')
    .attr('cx', x(9)).attr('cy', y(chartData.speed[3] * mult))
    .attr('r', 7).attr('fill', '#102f3b').attr('stroke', '#80e3d6')
  marker
    .append('circle')
    .attr('cx', x(9)).attr('cy', y(chartData.speed[3] * mult))
    .attr('r', 3).attr('fill', '#8befdf')

  // 交互：鼠标滑过显示 tooltip
  svg
    .append('rect')
    .attr('x', m.l).attr('y', m.t)
    .attr('width', W - m.l - m.r).attr('height', H - m.t - m.b)
    .attr('fill', 'transparent')
    .on('pointermove', function (event) {
      const px = d3.pointer(event)[0]
      const hour = Math.max(0, Math.min(24, Math.round(x.invert(px) / 3) * 3))
      const i = hour / 3
      if (!tip) return
      marker.attr('transform', `translate(${x(hour) - x(9)},0)`)
      tip.innerHTML = `<b>${props.unitKey} · ${String(hour).padStart(2, '0')}:00</b><br>`
        + `风速 ${((chartData.speed[i] * mult) / 4).toFixed(1)} m/s<br>`
        + `负荷 ${(chartData.load[i] * mult).toFixed(1)} kW<br>`
        + `理论负荷 ${(chartData.theory[i] * mult).toFixed(1)} kW`
      tip.style.display = 'block'
      // 相对容器定位
      const containerRect = (svgEl.parentNode as HTMLElement).getBoundingClientRect()
      tip.style.left = event.clientX - containerRect.left - 170 + 'px'
      tip.style.top = event.clientY - containerRect.top - 50 + 'px'
    })
    .on('pointerleave', () => { if (tip) tip.style.display = 'none' })
}

function toggleSeries(k: 'speed' | 'load' | 'theory') {
  visible.value[k] = !visible.value[k]
  drawChart()
}

onMounted(drawChart)
watch(() => [props.unitKey, visible.value], drawChart, { deep: true })
</script>

<template>
  <div class="chart-wrapper">
    <div class="chart-legend">
      <span>(kW)</span>
      <button @click="toggleSeries('speed')" :aria-pressed="visible.speed">
        <i style="--series: #98e4dc"></i>风速
      </button>
      <button @click="toggleSeries('load')" :aria-pressed="visible.load">
        <i style="--series: #369ed3"></i>负荷
      </button>
      <button @click="toggleSeries('theory')" :aria-pressed="visible.theory">
        <i style="--series: #c9bfdc"></i>理论负荷
      </button>
      <span>(m/s)</span>
    </div>

    <svg ref="svgRef" viewBox="0 0 380 245" role="img" aria-label="风速与功率全天趋势"></svg>
    <div ref="tooltipRef" class="wind-tooltip" role="tooltip"></div>
  </div>
</template>

<style scoped lang="less">
.chart-wrapper {
  position: relative;
}

svg {
  width: 100%;
  height: 248px;
  overflow: visible;
}

.wind-tooltip {
  position: absolute;
  z-index: 30;
  display: none;
  border: 1px solid #6ec7d87a;
  padding: 12px 16px;
  background: #07192cef;
  pointer-events: none;
  font-size: 12px;
  line-height: 1.9;
  box-shadow: 0 6px 30px #0007;
  min-width: 130px;
  color: #c2cee0;
}

.chart-legend {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  margin: 19px 5px 5px;
  color: #b2c7df;
  gap: 8px;

  > span {
    font-size: 11px;
  }

  button {
    font-size: 12px;
    padding: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    color: #bbd3e6;
    background: none;
    border: 0;
    cursor: pointer;

    &[aria-pressed='false'] {
      opacity: 0.3;
    }

    i {
      width: 10px;
      height: 10px;
      border: 1px solid var(--series);
      box-shadow: 0 0 0 3px #29627a55;
      border-radius: 50%;
      background: #12304c;
      position: relative;

      &::after {
        content: '';
        width: 16px;
        height: 1px;
        background: var(--series);
        position: absolute;
        left: -4px;
        top: 4px;
      }
    }
  }
}
</style>
