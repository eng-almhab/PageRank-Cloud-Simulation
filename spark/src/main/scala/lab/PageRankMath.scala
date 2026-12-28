package lab

/** Pure PageRank arithmetic shared by the GraphX job and unit tests. */
object PageRankMath {
  def outgoingShare(rank: Double, outDegree: Int): Double = {
    if (outDegree <= 0) 0.0 else rank / outDegree.toDouble
  }

  def nextRank(
      damping: Double,
      vertexCount: Long,
      incomingShare: Double,
      danglingMass: Double
  ): Double = {
    require(vertexCount > 0, "vertexCount must be positive")
    require(damping >= 0.0 && damping <= 1.0, "damping must be between 0 and 1")
    (1.0 - damping) / vertexCount.toDouble +
      damping * (incomingShare + danglingMass / vertexCount.toDouble)
  }
}
