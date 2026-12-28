ThisBuild / scalaVersion := "2.12.18"
ThisBuild / version := "1.0"
ThisBuild / organization := "edu.pageranklab"

name := "pagerank-graphx-lab"

libraryDependencies ++= Seq(
  "org.apache.spark" %% "spark-core" % "3.5.1" % "provided",
  "org.apache.spark" %% "spark-graphx" % "3.5.1" % "provided",
  "org.scalatest" %% "scalatest" % "3.2.18" % Test
)

Compile / mainClass := Some("lab.PageRankJob")
