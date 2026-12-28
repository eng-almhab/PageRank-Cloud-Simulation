package lab

import org.scalatest.funsuite.AnyFunSuite

class PageRankMathSpec extends AnyFunSuite {
  test("outgoing rank is divided equally across source links") {
    assert(math.abs(PageRankMath.outgoingShare(0.1, 3) - (0.1 / 3.0)) < 1e-12)
    assert(PageRankMath.outgoingShare(0.1, 0) == 0.0)
  }

  test("worked classroom example includes teleport and dangling redistribution") {
    val pageThree = PageRankMath.nextRank(
      damping = 0.85,
      vertexCount = 10,
      incomingShare = (0.1 / 3.0) + (0.1 / 2.0) + (0.1 / 2.0),
      danglingMass = 0.1
    )
    assert(math.abs(pageThree - 0.13683333333333333) < 1e-12)
  }

  test("one complete iteration conserves total PageRank mass") {
    val count = 10
    val damping = 0.85
    val edges = Seq(
      (0, 1), (0, 2), (0, 3), (1, 2), (1, 3),
      (2, 0), (2, 3), (2, 4), (3, 4), (4, 2), (4, 5),
      (5, 3), (5, 6), (6, 4), (6, 7), (7, 6), (7, 8),
      (8, 6), (8, 9)
    )
    val ranks = Array.fill(count)(1.0 / count)
    val outDegrees = Array.fill(count)(0)
    edges.foreach { case (source, _) => outDegrees(source) += 1 }
    val danglingMass = ranks.indices.filter(outDegrees(_) == 0).map(ranks(_)).sum
    val incoming = Array.fill(count)(0.0)
    edges.foreach { case (source, target) =>
      incoming(target) += PageRankMath.outgoingShare(ranks(source), outDegrees(source))
    }

    val next = ranks.indices.map { vertex =>
      PageRankMath.nextRank(damping, count, incoming(vertex), danglingMass)
    }
    assert(math.abs(next.sum - 1.0) < 1e-12)
    assert(math.abs(next(2) - 0.13683333333333333) < 1e-12)
  }
}
