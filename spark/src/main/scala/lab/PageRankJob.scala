package lab

import org.apache.spark.SparkConf
import org.apache.spark.SparkContext
import org.apache.spark.graphx._
import org.apache.spark.rdd.RDD
import org.apache.spark.storage.StorageLevel

object PageRankJob {
  private val Damping = 0.85
  private val DefaultTolerance = 0.000001
  private val DefaultMaxIterations = 30

  def main(args: Array[String]): Unit = {
    require(args.length >= 3, "Usage: PageRankJob <edge-list-path> <output-directory> <partitions> [tolerance] [max-iterations]")
    val edgePath = args(0)
    val outputDir = args(1)
    val partitions = args(2).toInt
    val tolerance = if (args.length >= 4) args(3).toDouble else DefaultTolerance
    val maxIterations = if (args.length >= 5) args(4).toInt else DefaultMaxIterations
    require(partitions >= 1, "partitions must be >= 1")
    require(tolerance > 0.0, "tolerance must be > 0")
    require(maxIterations >= 1, "max-iterations must be >= 1")

    val conf = new SparkConf().setAppName("PageRankBigDataSimulation")
    // spark-submit supplies the master; local mode is configured outside this job.
    val sc = new SparkContext(conf)
    try {
      val started = System.nanoTime()
      val loadedGraph = GraphLoader.edgeListFile(sc, edgePath, numEdgePartitions = partitions)
      val graph = loadedGraph.partitionBy(PartitionStrategy.RandomVertexCut, partitions)
        .persist(StorageLevel.MEMORY_AND_DISK)
      val vertexCount = graph.vertices.count()
      val edgeCount = graph.edges.count()
      require(vertexCount > 0, "The input graph must contain at least one vertex")

      val initialRank = 1.0 / vertexCount.toDouble
      val initialVertices: RDD[(VertexId, (Double, Int))] =
        graph.outerJoinVertices(graph.outDegrees) {
          (id, attr, degree) => (initialRank, degree.getOrElse(0))
        }.vertices

      var rankGraph = Graph(initialVertices, graph.edges).persist(StorageLevel.MEMORY_AND_DISK)
      rankGraph.vertices.count()
      val iterationMetrics = scala.collection.mutable.ArrayBuffer[String]()
      var iteration = 0
      var delta = Double.PositiveInfinity
      var converged = false

      while (iteration < maxIterations && !converged) {
        iteration += 1
        val danglingMass = rankGraph.vertices
          .filter { case (_, (rank, outDegree)) => outDegree == 0 }
          .map { case (_, (rank, _)) => rank }
          .sum()

        val contributions = rankGraph.aggregateMessages[Double](
          context => {
            val (rank, outDegree) = context.srcAttr
            if (outDegree > 0) context.sendToDst(PageRankMath.outgoingShare(rank, outDegree))
          },
          _ + _
        )

        val nextVertices: RDD[(VertexId, (Double, Int))] =
          rankGraph.vertices.leftOuterJoin(contributions).mapValues {
            case ((_, outDegree), incoming) =>
              val received = incoming.getOrElse(0.0)
              val nextRank = (1.0 - Damping) / vertexCount.toDouble +
                Damping * (received + danglingMass / vertexCount.toDouble)
              (nextRank, outDegree)
          }

        val nextGraph = Graph(nextVertices, graph.edges).persist(StorageLevel.MEMORY_AND_DISK)
        nextGraph.vertices.count()
        delta = rankGraph.vertices.join(nextGraph.vertices)
          .map { case (_, ((oldRank, _), (newRank, _))) => math.abs(newRank - oldRank) }
          .sum()

        val snapshotPath = f"$outputDir/iterations/iteration-$iteration%03d"
        nextGraph.vertices.map { case (id, (rank, _)) => s"$id,$rank" }
          .saveAsTextFile(snapshotPath)
        iterationMetrics += f"iteration=$iteration,delta=$delta%.12f,dangling_mass=$danglingMass%.12f"

        rankGraph.unpersistVertices(blocking = false)
        rankGraph = nextGraph
        converged = delta <= tolerance
      }

      rankGraph.vertices.map { case (id, (rank, _)) => s"$id,$rank" }
        .saveAsTextFile(outputDir + "/ranks")
      sc.parallelize(iterationMetrics.toSeq, 1).saveAsTextFile(outputDir + "/iteration-metrics")
      val elapsed = (System.nanoTime() - started).toDouble / 1e9
      sc.parallelize(Seq(
        s"vertices=$vertexCount",
        s"edges=$edgeCount",
        s"partitions=$partitions",
        s"iterations=$iteration",
        s"converged=$converged",
        f"final_delta=$delta%.12f",
        s"tolerance=$tolerance",
        f"pagerank_compute_seconds=$elapsed%.4f"
      ), 1).saveAsTextFile(outputDir + "/metrics")

      println(s"PageRank completed: iterations=$iteration, converged=$converged, output=$outputDir")
      rankGraph.unpersist(blocking = false)
      graph.unpersist(blocking = false)
    } finally {
      sc.stop()
    }
  }
}
