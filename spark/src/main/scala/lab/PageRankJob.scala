package lab

import org.apache.spark.{SparkConf, SparkContext}
import org.apache.spark.graphx._
import org.apache.spark.graphx.lib._

object PageRankJob {
  def main(args: Array[String]): Unit = {
    require(args.length >= 3, "Usage: PageRankJob <edge-list-path> <output-directory> <partitions>")
    val edgePath = args(0)
    val outputDir = args(1)
    val partitions = args(2).toInt
    val conf = new SparkConf().setAppName("PageRankBigDataSimulation")
    // spark-submit supplies the master; local mode is configured outside this job.
    val sc = new SparkContext(conf)
    try {
      val rawGraph = GraphLoader.edgeListFile(sc, edgePath, numEdgePartitions = partitions)
      val graph = rawGraph.partitionBy(PartitionStrategy.RandomVertexCut, partitions)
      val start = System.nanoTime()
      val ranks = graph.pageRank(0.0001).vertices
      val elapsed = (System.nanoTime() - start).toDouble / 1e9
      ranks.map { case (id, rank) => s"$id,$rank" }.saveAsTextFile(outputDir + "/ranks")
      sc.parallelize(Seq(
        s"vertices=${graph.vertices.count()}",
        s"edges=${graph.edges.count()}",
        s"partitions=$partitions",
        f"pagerank_compute_seconds=$elapsed%.4f"
      ), 1).saveAsTextFile(outputDir + "/metrics")
      println(s"PageRank completed: $outputDir/ranks")
    } finally { sc.stop() }
  }
}
